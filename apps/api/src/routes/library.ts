import type { media_assets, Prisma } from '@aera/db';
import { recordActivity } from '@aera/db/members';
import { z } from 'zod';
import { requirePlayable } from '../lib/access';
import { avatarView, imageView } from '../lib/images';
import { libraryCreators, libraryRows, validEntitlement } from '../lib/library';
import { pageQuery } from '../lib/pagination';
import { notFound, Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Zeitpunkt und ID der letzten Zeile. */
const cursorValue = z
  .string()
  .transform((v) => Buffer.from(v, 'base64url').toString().split('|'))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]));

const creatorPart = {
  creators: { include: { media_assets_creators_id_avatar_media_idTomedia_assets: true } },
} as const;
const postPart = {
  ...creatorPart,
  post_media: { orderBy: { position: 'asc' }, include: { media_assets: true } },
} satisfies Prisma.postsInclude;
type LibraryPost = Prisma.postsGetPayload<{ include: typeof postPart }>;

/** So viele Beiträge passen auf die Leseliste. Jedes Gerät lädt sie samt Bildern. */
const READING_LIST_MAX = 100;

/** Bibliothek der Fans (F-4) und Leseliste (F-8). */
export async function libraryRoutes(app: App) {
  const { db, env } = app.ctx;

  const creatorView = (creator: LibraryPost['creators']) => ({
    id: creator.id,
    handle: creator.handle,
    name: creator.name,
    avatar: avatarView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets),
  });
  const coversOf = (posts: LibraryPost[]) =>
    db.media_assets.findMany({
      where: { id: { in: posts.flatMap((p) => p.post_media.flatMap((m) => m.cover_media_id ?? [])) } },
    });
  /** Das erste Bild, sonst das erste Cover, sonst das Standbild des ersten Videos. */
  const postImage = (post: LibraryPost, covers: media_assets[]): media_assets | null =>
    post.post_media.find((m) => m.media_assets.kind === 'image')?.media_assets ??
    covers.find((c) => post.post_media.some((m) => m.cover_media_id === c.id)) ??
    post.post_media.find((m) => m.media_assets.kind === 'video' && m.media_assets.status === 'ready')
      ?.media_assets ??
    null;

  app.get(
    '/library',
    {
      config: { access: 'user' },
      schema: {
        querystring: pageQuery.extend({
          creator_id: z.uuid().optional(),
          kind: z.enum(['post', 'product', 'course']).optional(),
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
      const [posts, products, courses] = await Promise.all([
        db.posts.findMany({ where: { id: { in: ids('post') } }, include: postPart }),
        db.products.findMany({
          where: { id: { in: ids('product') } },
          include: { ...creatorPart, media_assets: true },
        }),
        db.courses.findMany({
          where: { id: { in: ids('course') } },
          include: { ...creatorPart, media_assets: true },
        }),
      ]);
      const covers = await coversOf(posts);
      const items = shown.map((row) => {
        const post = row.kind === 'post' ? posts.find((p) => p.id === row.id)! : null;
        const other = post ? null : [...products, ...courses].find((p) => p.id === row.id)!;
        const { creators: creator } = (post ?? other)!;
        return {
          kind: row.kind,
          id: row.id,
          title: post?.title ?? other!.name,
          slug: (post ?? other)!.slug,
          post_type: post?.type ?? null,
          creator: creatorView(creator),
          cover: imageView(env, post ? postImage(post, covers) : other!.media_assets),
          source: row.source,
          added_at: row.added_at,
          ends_at: row.ends_at,
          progress_ms: row.progress_ms,
          duration_ms: row.duration_ms,
          last_opened_at: row.last_opened_at,
          lessons: row.lessons,
          lessons_done: row.lessons_done,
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
        avatar: avatarView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets),
        online: creator.status === 'published',
        following: creator.follows.length > 0,
        email_opt_in: Boolean(creator.follows[0]?.email_opt_in_at),
        membership: rows.find((r) => r.id === creator.id)?.tier ?? null,
      })),
    };
  });

  /** Leseliste, zuletzt Gemerktes zuerst. Was die Person gerade nicht öffnen darf, fehlt, bis sie es wieder darf. */
  app.get(
    '/library/reading-list',
    { config: { access: 'user' }, schema: { querystring: z.object({ post_id: z.uuid().optional() }) } },
    async (request) => {
      const { userId } = requireAuth(request);
      const post_id = request.query.post_id ?? null;
      const rows = await db.$queryRaw<{ post_id: string; created_at: Date }[]>`
        select r.post_id, r.created_at from reading_list_items r join posts p on p.id = r.post_id
        where r.user_id = ${userId}::uuid and (${post_id}::uuid is null or r.post_id = ${post_id}::uuid)
          and p.deleted_at is null and p.status in ('published', 'archived')
          and can_access(${userId}::uuid, 'post', r.post_id)
        order by r.created_at desc, r.post_id`;
      const posts = await db.posts.findMany({
        where: { id: { in: rows.map((r) => r.post_id) } },
        include: postPart,
      });
      const covers = await coversOf(posts);
      return {
        items: rows.map(({ post_id, created_at }) => {
          const post = posts.find((p) => p.id === post_id)!;
          return {
            id: post.id,
            title: post.title,
            slug: post.slug,
            post_type: post.type,
            creator: creatorView(post.creators),
            cover: imageView(env, postImage(post, covers)),
            added_at: created_at,
            updated_at: post.updated_at,
          };
        }),
      };
    },
  );

  const readingListItem = {
    config: { access: 'user', fromPages: true },
    schema: { params: z.object({ postId: z.uuid() }) },
  } as const;
  app.put('/library/reading-list/:postId', readingListItem, async (request, reply) => {
    const { userId: user_id } = requireAuth(request);
    const { postId: post_id } = request.params;
    const [post] = await db.$queryRaw<unknown[]>`
      select 1 from posts where id = ${post_id}::uuid and deleted_at is null
        and status in ('published', 'archived') and can_access(${user_id}::uuid, 'post', id)`;
    if (!post) throw notFound();
    const others = await db.reading_list_items.count({ where: { user_id, post_id: { not: post_id } } });
    if (others >= READING_LIST_MAX) {
      throw new Problem(409, 'reading_list_full', `Auf die Leseliste passen ${READING_LIST_MAX} Beiträge`);
    }
    await db.reading_list_items.upsert({
      where: { user_id_post_id: { user_id, post_id } },
      create: { user_id, post_id },
      update: {},
    });
    return reply.code(204).send();
  });
  app.delete('/library/reading-list/:postId', readingListItem, async (request, reply) => {
    const { userId: user_id } = requireAuth(request);
    await db.reading_list_items.deleteMany({ where: { user_id, post_id: request.params.postId } });
    return reply.code(204).send();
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
