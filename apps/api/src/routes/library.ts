import type { media_assets } from '@aera/db';
import { recordActivity } from '@aera/db/members';
import { z } from 'zod';
import { requirePlayable } from '../lib/access';
import { imageView } from '../lib/images';
import { libraryCreators, libraryRows, validEntitlement } from '../lib/library';
import { pageQuery } from '../lib/pagination';
import { Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Zeitpunkt und ID der letzten Zeile. */
const cursorValue = z
  .string()
  .transform((v) => Buffer.from(v, 'base64url').toString().split('|'))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]));

/** Bibliothek der Fans (F-4). */
export async function libraryRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get(
    '/library',
    {
      config: { access: 'user' },
      schema: {
        querystring: pageQuery.extend({
          creator_id: z.uuid().optional(),
          kind: z.enum(['post', 'product']).optional(),
          query: z.string().trim().max(100).optional(),
          state: z.enum(['in_progress']).optional(),
        }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { cursor, limit, state, ...filter } = request.query;
      const in_progress = state === 'in_progress';
      const after = cursor === undefined ? undefined : cursorValue.safeParse(cursor);
      if (after && !after.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
      const rows = await libraryRows(db, userId, {
        ...filter,
        in_progress,
        after: after && { time: after.data[0], id: after.data[1] },
        limit: limit + 1,
      });
      const shown = rows.slice(0, limit);
      const ids = (kind: string) => shown.filter((r) => r.kind === kind).map((r) => r.id);
      const creators = {
        creators: { include: { media_assets_creators_id_avatar_media_idTomedia_assets: true } },
      };
      const [posts, products] = await Promise.all([
        db.posts.findMany({
          where: { id: { in: ids('post') } },
          include: {
            ...creators,
            post_media: {
              orderBy: { position: 'asc' },
              include: { media_assets: true },
            },
          },
        }),
        db.products.findMany({
          where: { id: { in: ids('product') } },
          include: { ...creators, media_assets: true },
        }),
      ]);
      const covers = await db.media_assets.findMany({
        where: {
          id: { in: posts.flatMap((p) => p.post_media.flatMap((m) => m.cover_media_id ?? [])) },
        },
      });
      const items = shown.map((row) => {
        const post = row.kind === 'post' ? posts.find((p) => p.id === row.id)! : null;
        const product = post ? null : products.find((p) => p.id === row.id)!;
        const { creators: creator } = (post ?? product)!;
        const image: media_assets | null = post
          ? (post.post_media.find((m) => m.media_assets.kind === 'image')?.media_assets ??
            covers.find((c) => post.post_media.some((m) => m.cover_media_id === c.id)) ??
            post.post_media.find((m) => m.media_assets.kind === 'video' && m.media_assets.status === 'ready')
              ?.media_assets ??
            null)
          : product!.media_assets;
        return {
          kind: row.kind,
          id: row.id,
          title: post?.title ?? product!.name,
          slug: (post ?? product)!.slug,
          post_type: post?.type ?? null,
          creator: {
            id: creator.id,
            handle: creator.handle,
            name: creator.name,
            avatar: imageView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets),
          },
          cover: imageView(env, image),
          source: row.source,
          added_at: row.added_at,
          ends_at: row.ends_at,
          progress_ms: row.progress_ms,
          duration_ms: row.duration_ms,
          last_opened_at: row.last_opened_at,
        };
      });
      const last = rows.length > limit ? shown.at(-1) : undefined;
      const time = last && (in_progress ? last.last_opened_at! : last.added_at);
      return {
        items,
        next_cursor: last ? Buffer.from(`${time!.toISOString()}|${last.id}`).toString('base64url') : null,
      };
    },
  );

  /** Wem man folgt, wo man Mitglied ist oder etwas gekauft hat, nach Namen. */
  app.get('/library/creators', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    const rows = await db.$queryRaw<{ id: string; tier: string | null }[]>`
      select c.id, (
        select t.name from entitlements e join tiers t on t.id = e.resource_id
        where e.user_id = ${userId}::uuid and e.creator_id = c.id and e.resource_type = 'tier' and ${validEntitlement}
        order by e.created_at desc limit 1) as tier
      from creators c where c.id in (${libraryCreators(userId)})`;
    const creators = await db.creators.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: {
        media_assets_creators_id_avatar_media_idTomedia_assets: true,
        follows: { where: { user_id: userId, unfollowed_at: null } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return {
      items: creators.map((creator) => ({
        id: creator.id,
        handle: creator.handle,
        name: creator.name,
        avatar: imageView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets),
        online: creator.status === 'published',
        following: creator.follows.length > 0,
        email_opt_in: Boolean(creator.follows[0]?.email_opt_in_at),
        membership: rows.find((r) => r.id === creator.id)?.tier ?? null,
      })),
    };
  });

  /** Merkt sich, wo jemand aufgehört hat. Wer am Ende ankommt, beginnt beim nächsten Mal von vorn. */
  app.put(
    '/library/progress/:mediaId',
    {
      config: { access: 'user', fromPages: true },
      schema: {
        params: z.object({ mediaId: z.uuid() }),
        body: z.strictObject({
          position_ms: z
            .number()
            .int()
            .min(0)
            .max(2 ** 40),
          completed: z.boolean().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const { mediaId: media_id } = request.params;
      const { position_ms, completed } = request.body;
      const media = await requirePlayable(db, request.auth, media_id, ['audio', 'video']);
      const end = media.duration_ms === null ? position_ms : Number(media.duration_ms);
      const now = new Date();
      const data = {
        position_ms: completed ? 0 : Math.min(position_ms, end),
        completed_at: completed ? now : null,
        updated_at: now,
      };
      await db.content_progress.upsert({
        where: { user_id_media_id: { user_id, media_id } },
        create: { user_id, media_id, ...data },
        update: data,
      });
      if (media.creator_id) await recordActivity(db, media.creator_id, user_id);
      return reply.code(204).send();
    },
  );
}
