import { FAN_NOTIFICATIONS, NOTIFICATIONS } from '@aera/core/page';
import { iosEndpoint, iosPush, isPushEndpoint, macEndpoint, vapidPublicKey } from '@aera/core/push';
import { z } from 'zod';
import { avatarView } from '../lib/images';
import { libraryCreators, validEntitlement } from '../lib/library';
import { setNotification } from '../lib/notifications';
import { invalidField, notFound } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const pref = z.strictObject({
  creator_id: z.uuid(),
  kind: z.enum(NOTIFICATIONS),
  email_enabled: z.boolean(),
  push_enabled: z.boolean(),
});
const change = pref
  .partial({ email_enabled: true, push_enabled: true })
  .refine((p) => p.email_enabled !== undefined || p.push_enabled !== undefined, 'ändert nichts');
const key = (bytes: number) =>
  z
    .string()
    .max(200)
    .refine((v) => Buffer.from(v, 'base64url').length === bytes, 'hat die falsche Länge');

/**
 * E-Mails und Mitteilungen auf dem Gerät je Creator und Art (F-6, F-8). E-Mails zu neuen Beiträge hängen an der Zustimmung beim Folgen (`follows.email_opt_in_at`),
 * alles andere steht in `notification_prefs` und gilt, bis es jemand abbestellt.
 */
export async function notificationRoutes(app: App) {
  const { db, env } = app.ctx;

  /**
   * Creator, von denen etwas kommen kann: die eigene Seite, die der Bibliothek und alle, denen man geschrieben oder bei
   * denen man kommentiert oder im Forum mitgemacht hat.
   */
  async function load(userId: string) {
    const [creators, saved, subscribed, forums, memberships] = await Promise.all([
      db.$queryRaw<{ id: string }[]>`
        select c.id from creators c where c.status <> 'deleted' and (c.owner_user_id = ${userId}::uuid or c.id in (${libraryCreators(userId)})
          or exists (select 1 from comments m
            where m.creator_id = c.id and m.user_id = ${userId}::uuid and m.deleted_at is null)
          or exists (select 1 from conversations t
            where t.creator_id = c.id and t.user_id = ${userId}::uuid and t.last_message_at is not null)
          or exists (select 1 from forum_members f where f.creator_id = c.id and f.user_id = ${userId}::uuid))`.then(
        (rows) =>
          db.creators.findMany({
            where: { id: { in: rows.map((r) => r.id) } },
            include: {
              media_assets_creators_id_avatar_media_idTomedia_assets: true,
              follows: { where: { user_id: userId, unfollowed_at: null } },
              conversations: { where: { user_id: userId, last_message_at: { not: null } } },
            },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
          }),
      ),
      db.notification_prefs.findMany({ where: { user_id: userId } }),
      db.subscriptions.findMany({
        where: { user_id: userId, status: { not: 'incomplete' } },
        select: { creator_id: true },
      }),
      db.forum_members.findMany({ where: { user_id: userId }, distinct: ['creator_id'] }),
      db.$queryRaw<{ creator_id: string }[]>`
        select distinct e.creator_id from entitlements e
        where e.user_id = ${userId}::uuid and e.resource_type = 'tier' and ${validEntitlement}`,
    ]);
    const inForum = new Set(forums.map((row) => row.creator_id));
    return {
      push_key: env.VAPID_PRIVATE_KEY ? vapidPublicKey(env.VAPID_PRIVATE_KEY) : null,
      creators: creators.map((c) => ({
        id: c.id,
        handle: c.handle,
        name: c.name,
        avatar: avatarView(env, c.media_assets_creators_id_avatar_media_idTomedia_assets),
      })),
      prefs: creators.flatMap((c) =>
        (c.owner_user_id === userId
          ? (['creator_tasks', 'post_comment', 'community'] as const)
          : FAN_NOTIFICATIONS
        ).flatMap((kind): z.infer<typeof pref>[] => {
          if (kind === 'community' && !inForum.has(c.id)) return [];
          const row =
            saved.find((p) => p.kind === kind && p.creator_id === c.id) ??
            saved.find((p) => p.kind === kind && p.creator_id === null);
          const push_enabled = row?.push_enabled ?? true;
          // Zu Kommentaren gibt es keine E-Mail, es wären schnell viele. Der Schalter gilt für Glocke und Geräte.
          if (kind === 'post_comment')
            return [{ creator_id: c.id, kind, email_enabled: false, push_enabled }];
          const follow = c.follows[0];
          if (kind === 'new_post')
            return follow
              ? [{ creator_id: c.id, kind, email_enabled: follow.email_opt_in_at !== null, push_enabled }]
              : [];
          const member = memberships.some((m) => m.creator_id === c.id);
          if (kind === 'live' && !follow && !member) return [];
          // Ein Gespräch beginnt immer der Fan. Vorher gibt es dazu nichts einzustellen.
          if (kind === 'message' && !c.conversations.length) return [];
          // Angebote bekommt, wer Mitglied ist oder war.
          if (kind === 'offer' && !subscribed.some((m) => m.creator_id === c.id)) return [];
          // E-Mails zu Streams gehen an Mitglieder und an alle, die beim Folgen E-Mails zugestimmt haben.
          const start = kind !== 'live' || member || Boolean(follow?.email_opt_in_at);
          return [{ creator_id: c.id, kind, email_enabled: row?.email_enabled ?? start, push_enabled }];
        }),
      ),
    };
  }

  app.get('/me/notification-prefs', { config: { access: 'user' } }, (request) =>
    load(requireAuth(request).userId),
  );

  /** Ändert nur, was mitkommt. */
  app.put(
    '/me/notification-prefs',
    {
      config: { access: 'user' },
      schema: { body: z.strictObject({ prefs: z.array(change).min(1).max(200) }) },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const known = (await load(userId)).prefs;
      const { prefs } = request.body;
      prefs.forEach(({ creator_id, kind, email_enabled }, i) => {
        if (kind === 'post_comment' && email_enabled)
          throw invalidField(
            `prefs.${i}.email_enabled`,
            'unsupported',
            'Zu Kommentaren gibt es keine E-Mails',
          );
        if (!known.some((p) => p.creator_id === creator_id && p.kind === kind))
          throw invalidField(`prefs.${i}.creator_id`, 'not_found', 'Dazu gibt es keine Benachrichtigungen');
      });
      await db.$transaction(async (tx) => {
        for (const { creator_id, kind, email_enabled, push_enabled } of prefs) {
          if (kind === 'new_post' && email_enabled !== undefined) {
            // Wer schon zugestimmt hat, behält den Zeitpunkt der Zustimmung.
            await tx.follows.updateMany({
              where: {
                creator_id,
                user_id: userId,
                unfollowed_at: null,
                email_opt_in_at: email_enabled ? null : { not: null },
              },
              data: { email_opt_in_at: email_enabled ? new Date() : null },
            });
          }
          const rest = kind === 'new_post' ? { push_enabled } : { email_enabled, push_enabled };
          if (Object.values(rest).some((value) => value !== undefined))
            await setNotification(tx, { user_id: userId, creator_id, kind, ...rest });
        }
      });
      return load(userId);
    },
  );

  // Die vorhandene Abo-Tabelle bindet auch ein Apple-Gerät an exakt eine Sitzung.
  // Nur Web Push benötigt die beiden Browser-Schlüssel.
  async function registerDevice(
    user_id: string,
    session_id: string,
    endpoint: string,
    p256dh = '',
    auth = '',
  ) {
    const data = { user_id, session_id, p256dh, auth };
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from sessions where id = ${session_id}::uuid for update`;
      await tx.push_subscriptions.deleteMany({ where: { session_id, endpoint: { not: endpoint } } });
      await tx.push_subscriptions.upsert({
        where: { endpoint },
        create: { endpoint, ...data },
        update: data,
      });
    });
  }

  for (const [route, endpoint] of [
    ['/me/ios-push', iosEndpoint],
    ['/me/mac-push', macEndpoint],
  ] as const) {
    app.put(
      route,
      {
        config: { access: 'user', perMinute: 30 },
        schema: { body: iosPush },
      },
      async (request, reply) => {
        if (!env.APNS_ENABLED) throw notFound();
        const { userId, sessionId } = requireAuth(request);
        await registerDevice(userId, sessionId, endpoint(request.body));
        return reply.code(204).send();
      },
    );
  }

  /** Schaltet Mitteilungen auf diesem Gerät ein. Sie gelten, bis die Sitzung endet. */
  app.put(
    '/me/push-subscription',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({
          endpoint: z.string().refine(isPushEndpoint, 'gehört zu keinem bekannten Dienst'),
          p256dh: key(65),
          auth: key(16),
        }),
      },
    },
    async (request, reply) => {
      const { userId: user_id, sessionId: session_id } = requireAuth(request);
      const { endpoint, p256dh, auth } = request.body;
      await registerDevice(user_id, session_id, endpoint, p256dh, auth);
      return reply.code(204).send();
    },
  );
  app.delete('/me/push-subscription', { config: { access: 'user' } }, async (request, reply) => {
    await db.push_subscriptions.deleteMany({ where: { session_id: requireAuth(request).sessionId } });
    return reply.code(204).send();
  });
}
