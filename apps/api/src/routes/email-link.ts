import { randomUUID } from 'node:crypto';
import { loginDeliveryKey } from '@aera/core/queues';
import { safeRedirectPath } from '@aera/core/redirect';
import { hashToken } from '@aera/core/tokens';
import type { DbLike } from '@aera/db';
import { followCreator } from '@aera/db/follows';
import { z } from 'zod';
import { notFound, Problem } from '../lib/problem';
import { requireProof } from '../lib/proof';
import { rateLimit } from '../lib/rate-limit';
import { normalizeEmail, requestPageLocale, resolveVerifiedUser, userView } from '../lib/users';
import { endSession, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Registrierung auf der Seite eines Creators. Eine frühere Zustimmung zu E-Mails bleibt bestehen. */
async function followFromLink(db: DbLike, user_id: string, creator_id: string, email_opt_in: boolean) {
  const open = await db.creators.count({
    where: { id: creator_id, status: 'published', owner_user_id: { not: user_id } },
  });
  if (!open) return;
  const opt_in = email_opt_in ? { email_opt_in_at: new Date() } : {};
  await followCreator(db, { creator_id, user_id, ...opt_in });
}

export async function emailLinkRoutes(app: App) {
  const { db, env, redis } = app.ctx;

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
      const receipt = request.headers['x-ovateo-delivery'] === '1' ? randomUUID() : undefined;
      const accepted = () =>
        reply
          .header('cache-control', 'no-store')
          .code(202)
          .send(receipt ? { receipt } : undefined);
      if (request.body.website) return accepted();
      await requireProof(request, '/auth/email-link');
      const email = normalizeEmail(request.body.email);
      const { follow } = request.body;
      const creator = follow && (await db.creators.findUnique({ where: { handle: follow.handle } }));
      if (follow && creator?.status !== 'published') throw notFound();
      // Schützt fremde Postfächer. Die Grenze gilt für jede Adresse gleich und verrät nicht, ob ein Konto besteht.
      await rateLimit(redis, `email-link:${email}`, 5, 15 * 60);
      await app.ctx.sendSignInEmail({
        email,
        ...(receipt && { receipt }),
        redirect_path: safeRedirectPath(request.body.redirect_path),
        locale: requestPageLocale(request),
        ...(follow && creator && { follow: { creator_id: creator.id, email_opt_in: follow.email_opt_in } }),
      });
      return accepted();
    },
  );

  // Nur die zufällige, kurzlebige Quittung dieser Anfrage zählt. Die Anmeldung
  // selbst erfordert weiterhin den einmaligen Link aus dem Postfach.
  app.post(
    '/auth/email-link/status',
    {
      config: { perMinute: 40 },
      schema: { body: z.strictObject({ receipt: z.uuidv4() }) },
    },
    async (request, reply) => {
      const id = await redis.get(loginDeliveryKey(request.body.receipt));
      const row =
        id && id !== 'failed'
          ? await db.email_messages.findFirst({ where: { id, kind: 'sign_in' }, select: { status: true } })
          : null;
      const failed = id === 'failed' || row?.status === 'bounced' || row?.status === 'failed';
      const status = failed ? 'failed' : row?.status === 'delivered' ? 'delivered' : 'pending';
      return reply.header('cache-control', 'no-store').send({ status });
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
        const user_id = await resolveVerifiedUser(tx, link.email, requestPageLocale(request));
        if (link.follow_creator_id) {
          await followFromLink(tx, user_id, link.follow_creator_id, link.follow_email_opt_in);
        }
        return user_id;
      });
      return userView(db, env, await startSession(request, reply, userId, { secondFactor: false }));
    },
  );

  app.post('/auth/sign-out', { config: { access: 'partial', guests: true } }, async (request, reply) => {
    await endSession(request, reply);
    return reply.code(204).send();
  });
}
