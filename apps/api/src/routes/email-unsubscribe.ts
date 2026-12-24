import { hashToken } from '@aera/core/tokens';
import { z } from 'zod';
import { setNotification } from '../lib/notifications';
import { Problem } from '../lib/problem';
import type { App } from '../plugins/validation';

const token = z.string().min(1).max(200);

/** Abmelden aus der E-Mail heraus, ohne Anmeldung (I-8). Der Link gilt beliebig oft und verfällt nicht. */
export async function emailUnsubscribeRoutes(app: App) {
  const { db, env } = app.ctx;

  async function unsubscribe(value: string) {
    const message = await db.email_messages.findUnique({
      where: { unsubscribe_token_hash: hashToken(value) },
      select: { creator_id: true, user_id: true, kind: true, to_email: true },
    });
    // Eine Einladung aus dem Patreon-Import geht an Leute ohne Konto (W-1).
    if (message?.creator_id && message.kind === 'invite') {
      await db.import_members.updateMany({
        where: { creator_id: message.creator_id, email: message.to_email, unsubscribed_at: null },
        data: { unsubscribed_at: new Date() },
      });
      return;
    }
    if (!message?.creator_id || !message.user_id) {
      throw new Problem(422, 'link_invalid', 'Der Link zum Abmelden ist ungültig');
    }
    if (['comment_reply', 'message', 'offer', 'creator_tasks', 'live', 'community'].includes(message.kind)) {
      const { creator_id, user_id, kind } = message;
      await setNotification(db, { creator_id, user_id, kind, email_enabled: false });
      return;
    }
    await db.follows.updateMany({
      where: { creator_id: message.creator_id, user_id: message.user_id },
      data: { email_opt_in_at: null },
    });
  }

  app.post(
    '/email-unsubscribe',
    { config: { perMinute: 30 }, schema: { body: z.strictObject({ token }) } },
    async (request, reply) => {
      await unsubscribe(request.body.token);
      return reply.code(204).send();
    },
  );

  /** Der Knopf im Mailprogramm (RFC 8058): Der Anbieter ruft die Adresse selbst auf, ohne Cookie und Origin. */
  await app.register(async (forms: App) => {
    for (const type of ['application/x-www-form-urlencoded', 'multipart/form-data'])
      forms.addContentTypeParser(type, { parseAs: 'string', bodyLimit: 16 * 1024 }, (_request, _body, done) =>
        done(null, undefined),
      );
    const querystring = z.object({ token });
    forms.post(
      '/email-unsubscribe/one-click',
      { config: { crossSite: true }, schema: { querystring } },
      async (request, reply) => {
        await unsubscribe(request.query.token);
        return reply.code(204).send();
      },
    );
    // Ältere Programme öffnen die Adresse im Browser. Ein Aufruf allein meldet niemanden ab, das täten auch Virenfilter.
    forms.get('/email-unsubscribe/one-click', { schema: { querystring } }, (request, reply) =>
      reply.redirect(`${env.WEB_ORIGIN}/abmelden#${encodeURIComponent(request.query.token)}`),
    );
  });
}
