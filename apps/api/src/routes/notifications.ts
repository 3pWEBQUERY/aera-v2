import { FAN_NOTIFICATIONS, NOTIFICATIONS } from '@aera/core/page';
import { z } from 'zod';
import { imageView } from '../lib/images';
import { libraryCreators } from '../lib/library';
import { setNotification } from '../lib/notifications';
import { invalidField } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const pref = z.strictObject({
  creator_id: z.uuid(),
  kind: z.enum(NOTIFICATIONS),
  email_enabled: z.boolean(),
});

/**
 * E-Mails je Creator und Art (F-6). Neue Beiträge hängen an der Zustimmung beim Folgen (`follows.email_opt_in_at`),
 * alles andere steht in `notification_prefs` und gilt, bis es jemand abbestellt.
 */
export async function notificationRoutes(app: App) {
  const { db, env } = app.ctx;

  /**
   * Creator, von denen etwas kommen kann: die eigene Seite, die der Bibliothek und alle, denen man geschrieben oder bei
   * denen man kommentiert oder im Forum mitgemacht hat.
   */
  async function load(userId: string) {
    const [creators, saved, forums] = await Promise.all([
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
      db.forum_members.findMany({ where: { user_id: userId }, distinct: ['creator_id'] }),
    ]);
    const inForum = new Set(forums.map((row) => row.creator_id));
    return {
      creators: creators.map((c) => ({
        id: c.id,
        handle: c.handle,
        name: c.name,
        avatar: imageView(env, c.media_assets_creators_id_avatar_media_idTomedia_assets),
      })),
      prefs: creators.flatMap((c) =>
        (c.owner_user_id === userId ? (['creator_tasks', 'community'] as const) : FAN_NOTIFICATIONS).flatMap(
          (kind): z.infer<typeof pref>[] => {
            const follow = c.follows[0];
            if (kind === 'new_post')
              return follow
                ? [{ creator_id: c.id, kind, email_enabled: follow.email_opt_in_at !== null }]
                : [];
            // Ein Gespräch beginnt immer der Fan. Vorher gibt es dazu nichts einzustellen.
            if (kind === 'message' && !c.conversations.length) return [];
            if (kind === 'community' && !inForum.has(c.id)) return [];
            const row =
              saved.find((p) => p.kind === kind && p.creator_id === c.id) ??
              saved.find((p) => p.kind === kind && p.creator_id === null);
            return [{ creator_id: c.id, kind, email_enabled: row?.email_enabled ?? true }];
          },
        ),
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
      schema: { body: z.strictObject({ prefs: z.array(pref).min(1).max(200) }) },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const known = (await load(userId)).prefs;
      const { prefs } = request.body;
      prefs.forEach(({ creator_id, kind }, i) => {
        if (!known.some((p) => p.creator_id === creator_id && p.kind === kind))
          throw invalidField(`prefs.${i}.creator_id`, 'not_found', 'Dazu gibt es keine Benachrichtigungen');
      });
      await db.$transaction(async (tx) => {
        for (const { creator_id, kind, email_enabled } of prefs) {
          if (kind === 'new_post') {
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
          } else {
            await setNotification(tx, { user_id: userId, creator_id, kind, email_enabled });
          }
        }
      });
      return load(userId);
    },
  );
}
