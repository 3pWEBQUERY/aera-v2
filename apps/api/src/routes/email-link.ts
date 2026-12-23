import { safeRedirectPath } from '@aera/core/redirect';
import { hashToken } from '@aera/core/tokens';
import { z } from 'zod';
import { Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { normalizeEmail, requestLocale, resolveVerifiedUser, userView } from '../lib/users';
import { endSession, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export async function emailLinkRoutes(app: App) {
  const { db, redis } = app.ctx;

  app.post(
    '/auth/email-link',
    {
      config: { perMinute: 10 },
      schema: {
        body: z.strictObject({
          email: z.string().trim().max(254).pipe(z.email()),
          redirect_path: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const email = normalizeEmail(request.body.email);
      // Schützt fremde Postfächer. Die Grenze gilt für jede Adresse gleich und verrät nicht, ob ein Konto besteht.
      await rateLimit(redis, `email-link:${email}`, 5, 15 * 60);
      await app.ctx.sendSignInEmail({
        email,
        redirect_path: safeRedirectPath(request.body.redirect_path),
        locale: requestLocale(request),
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
        return resolveVerifiedUser(tx, link.email, requestLocale(request));
      });
      return userView(db, await startSession(request, reply, userId, { secondFactor: false }));
    },
  );

  app.post('/auth/sign-out', { config: { access: 'partial', guests: true } }, async (request, reply) => {
    await endSession(request, reply);
    return reply.code(204).send();
  });
}
