import { safeRedirectPath } from '@aera/core/redirect';
import { hashToken } from '@aera/core/tokens';
import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { notFound, Problem } from '../lib/problem';
import { requireProof } from '../lib/proof';
import { rateLimit } from '../lib/rate-limit';
import { normalizeEmail, requestLocale, resolveVerifiedUser, userView } from '../lib/users';
import { endSession, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Registrierung auf der Seite eines Creators. Eine frühere Zustimmung zu E-Mails bleibt bestehen. */
async function followFromLink(db: DbLike, user_id: string, creator_id: string, email_opt_in: boolean) {
  const open = await db.creators.count({
    where: { id: creator_id, status: 'published', owner_user_id: { not: user_id } },
  });
  if (!open) return;
  const opt_in = email_opt_in ? { email_opt_in_at: new Date() } : {};
  await db.follows.upsert({
    where: { creator_id_user_id: { creator_id, user_id } },
    create: { creator_id, user_id, ...opt_in },
    update: { unfollowed_at: null, ...opt_in },
  });
}

export async function emailLinkRoutes(app: App) {
  const { db, redis } = app.ctx;

  app.post(
    '/auth/email-link',
    {
      config: { perMinute: 10, fromPages: true },
      schema: {
        body: z.strictObject({
          email: z.string().trim().max(254).pipe(z.email()),
          redirect_path: z.string().optional(),
          // Für Menschen unsichtbar.
          website: z.string().max(500).optional(),
          follow: z.strictObject({ handle: z.string().max(60), email_opt_in: z.boolean() }).optional(),
        }),
      },
    },
    async (request, reply) => {
      // Programme erfahren nicht, dass ihre Anfrage nirgends ankommt.
      if (request.body.website) return reply.code(202).send();
      await requireProof(request, '/auth/email-link');
      const email = normalizeEmail(request.body.email);
      const { follow } = request.body;
      const creator = follow && (await db.creators.findUnique({ where: { handle: follow.handle } }));
      if (follow && creator?.status !== 'published') throw notFound();
      // Schützt fremde Postfächer. Die Grenze gilt für jede Adresse gleich und verrät nicht, ob ein Konto besteht.
      await rateLimit(redis, `email-link:${email}`, 5, 15 * 60);
      await app.ctx.sendSignInEmail({
        email,
        redirect_path: safeRedirectPath(request.body.redirect_path),
        locale: requestLocale(request),
        ...(follow && creator && { follow: { creator_id: creator.id, email_opt_in: follow.email_opt_in } }),
      });
      return reply.code(202).send();
    },
  );

  app.post(
    '/auth/email-link/verify',
    { config: { perMinute: 20 }, schema: { body: z.strictObject({ token: z.string().min(1).max(200) }) } },
    async (request, reply) => {
      const userId = await db.$transaction(async (tx) => {
        const [link] = await tx.login_tokens.updateManyAndReturn({
          where: {
            token_hash: hashToken(request.body.token),
            purpose: { in: ['sign_in', 'guest_access'] },
            used_at: null,
            expires_at: { gt: new Date() },
          },
          data: { used_at: new Date() },
        });
        if (!link) throw new Problem(422, 'link_invalid', 'Der Link ist abgelaufen oder wurde schon benutzt');
        const user_id = await resolveVerifiedUser(tx, link.email, requestLocale(request));
        if (link.follow_creator_id) {
          await followFromLink(tx, user_id, link.follow_creator_id, link.follow_email_opt_in);
        }
        return user_id;
      });
      return userView(db, await startSession(request, reply, userId, { secondFactor: false }));
    },
  );

  app.post('/auth/sign-out', { config: { access: 'partial', guests: true } }, async (request, reply) => {
    await endSession(request, reply);
    return reply.code(204).send();
  });
}
