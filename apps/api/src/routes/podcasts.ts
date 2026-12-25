import { Readable } from 'node:stream';
import { creatorUrl } from '@aera/core/page';
import { feedAudioType, podcastXml } from '@aera/core/podcast';
import { textBlocks } from '@aera/core/rich-text';
import { titleFrom } from '@aera/core/uploads';
import { Prisma, type media_assets } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { avatarView } from '../lib/images';
import { libraryCreators } from '../lib/library';
import { feedIdOf, feedToken, isFeedToken } from '../lib/podcasts';
import { notFound } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';
import { siteUrl } from '../lib/site-url';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const creatorParams = z.object({ creatorId: z.uuid() });
const feedParams = z.object({ feedToken: z.string().max(100) });
const episodeParams = feedParams.extend({ episodeFile: z.string().max(60) });

/** Ältere Folgen bleiben auf der Seite; Podcast-Apps laden den ganzen Feed bei jeder Prüfung neu. */
const EPISODES_MAX = 300;
/** Lang genug für eine Folge mit Pausen: Apps holen sie stückweise über denselben Link. */
const LINK_SECONDS = 4 * 60 * 60;
/** So viele Anschlüsse dürfen über einen Feed am selben Tag Folgen laden. Mehr hat nur, wer den Link weitergibt. */
const NETWORKS_MAX = 20;
const DAY = 24 * 60 * 60;

interface Episode {
  post_id: string;
  media_id: string;
}

/** Privater Podcast-Feed je Mitglied (I-9). */
export async function podcastRoutes(app: App) {
  const { db, env, redis, storage } = app.ctx;

  /** Audio aus Beiträgen, die diese Person öffnen darf, nach derselben Prüfung wie auf der Seite. */
  const audible = (userId: string, more: Prisma.Sql) => Prisma.sql`
    from post_media m
    join posts p on p.id = m.post_id
    join media_assets a on a.id = m.media_id
    join creators c on c.id = p.creator_id
    where c.status = 'published' and c.podcast_enabled and p.status = 'published' and p.deleted_at is null
      and a.kind = 'audio' and a.status = 'ready' and a.deleted_at is null and a.storage_key is not null
      and ${more} and can_access(${userId}::uuid, 'post', p.id)`;

  async function feedViews(userId: string, more: Prisma.Sql) {
    const rows = await db.$queryRaw<{ id: string; episodes: number }[]>`
      select c.id, least(count(*), ${EPISODES_MAX})::int as episodes ${audible(userId, more)} group by c.id`;
    const [list, feeds] = await Promise.all([
      db.creators.findMany({
        where: { id: { in: rows.map((r) => r.id) } },
        include: { media_assets_creators_id_avatar_media_idTomedia_assets: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      db.podcast_feeds.findMany({ where: { user_id: userId } }),
    ]);
    return list.map((creator) => {
      const feed = feeds.find((f) => f.creator_id === creator.id);
      return {
        creator: {
          id: creator.id,
          handle: creator.handle,
          name: creator.name,
          avatar: avatarView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets),
        },
        episodes: rows.find((r) => r.id === creator.id)!.episodes,
        url: feed ? `${env.WEB_ORIGIN}/v1/podcast/${feedToken(env, feed)}` : null,
        last_opened_at: feed?.last_opened_at ?? null,
      };
    });
  }
  /** Ohne Audio für diese Person gibt es keinen Feed. */
  async function requirePodcast(userId: string, creatorId: string) {
    const [view] = await feedViews(userId, Prisma.sql`c.id = ${creatorId}::uuid`);
    if (!view) throw notFound();
    return view;
  }

  app.get('/library/podcasts', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    return {
      items: await feedViews(
        userId,
        Prisma.sql`(c.id in (${libraryCreators(userId)}) or exists (
      select 1 from podcast_feeds f where f.creator_id = c.id and f.user_id = ${userId}::uuid))`,
      ),
    };
  });

  app.put(
    '/library/podcasts/:creatorId',
    { config: { access: 'user' }, schema: { params: creatorParams } },
    async (request) => {
      const { userId } = requireAuth(request);
      const { creatorId } = request.params;
      await requirePodcast(userId, creatorId);
      await db.podcast_feeds.createMany({
        data: { user_id: userId, creator_id: creatorId },
        skipDuplicates: true,
      });
      return requirePodcast(userId, creatorId);
    },
  );

  app.post(
    '/library/podcasts/:creatorId/reset',
    { config: { access: 'user' }, schema: { params: creatorParams } },
    async (request) => {
      const { userId } = requireAuth(request);
      const { creatorId } = request.params;
      const { count } = await db.podcast_feeds.updateMany({
        where: { user_id: userId, creator_id: creatorId },
        data: { version: { increment: 1 }, last_opened_at: null },
      });
      if (!count) throw notFound();
      return requirePodcast(userId, creatorId);
    },
  );

  async function openFeed(request: FastifyRequest, token: string) {
    const id = feedIdOf(token);
    const feed =
      id && (await db.podcast_feeds.findUnique({ where: { id }, include: { creators: true, users: true } }));
    const { creators: creator, users: user } = feed || {};
    const valid =
      feed &&
      isFeedToken(env, feed, token) &&
      user?.status === 'active' &&
      creator?.status === 'published' &&
      creator.podcast_enabled;
    if (!valid) {
      await rateLimit(redis, `podcast-guess:${ipKey(request.ip)}`, 60, 3600);
      throw notFound();
    }
    return feed;
  }

  app.get('/podcast/:feedToken', { schema: { params: feedParams } }, async (request, reply) => {
    const feed = await openFeed(request, request.params.feedToken);
    await rateLimit(redis, `podcast:${feed.id}`, 240, 3600);
    const { user_id, creator_id } = feed;
    const rows = await db.$queryRaw<Episode[]>`
      select m.post_id, m.media_id ${audible(user_id, Prisma.sql`c.id = ${creator_id}::uuid`)}
      order by p.published_at desc, p.id desc, m.position limit ${EPISODES_MAX}`;
    const [posts, home, page] = await Promise.all([
      db.posts.findMany({
        where: { id: { in: rows.map((r) => r.post_id) } },
        include: {
          post_media: { include: { media_assets: true } },
          post_blocks: { orderBy: { position: 'asc' } },
        },
      }),
      siteUrl(db, env.WEB_ORIGIN, feed.creators),
      creatorUrl(env.WEB_ORIGIN, feed.creators.handle),
    ]);
    // Eine App prüft oft alle paar Minuten; mehr als eine Angabe je Stunde braucht niemand.
    if (!feed.last_opened_at || Date.now() - feed.last_opened_at.getTime() > 3_600_000)
      await db.podcast_feeds.updateMany({ where: { id: feed.id }, data: { last_opened_at: new Date() } });
    const url = `${env.WEB_ORIGIN}/v1/podcast/${request.params.feedToken}`;
    const { name, bio, locale } = feed.creators;
    const xml = podcastXml({
      url,
      title: name,
      text: bio ?? name,
      link: home,
      image: `${page}/podcastbild`,
      author: name,
      locale,
      episodes: rows.map(({ post_id, media_id }) => {
        const post = posts.find((p) => p.id === post_id)!;
        const { title, media_assets: media } = post.post_media.find((m) => m.media_id === media_id)!;
        const several = rows.filter((r) => r.post_id === post_id).length > 1;
        return {
          id: `${post_id}:${media_id}`,
          title: several ? `${post.title}: ${title ?? titleFrom(media.file_name)}` : post.title,
          text: notes(post.post_blocks) || (post.excerpt ?? ''),
          link: `${home}/beitrag/${post.slug}`,
          published_at: post.published_at ?? post.created_at,
          audio: {
            url: `${url}/${media.id}${ending(media)}`,
            type: media.mime_type,
            size_bytes: Number(media.size_bytes),
          },
          duration_ms: media.duration_ms === null ? null : Number(media.duration_ms),
        };
      }),
    });
    return reply
      .header('cache-control', 'private, max-age=300')
      .header('x-robots-tag', 'noindex')
      .type('application/rss+xml; charset=utf-8')
      .send(xml);
  });

  app.get(
    '/podcast/:feedToken/:episodeFile',
    { schema: { params: episodeParams } },
    async (request, reply) => {
      const feed = await openFeed(request, request.params.feedToken);
      const mediaId = z.uuid().safeParse(request.params.episodeFile.replace(/\.\w+$/, ''));
      if (!mediaId.success) throw notFound();
      const [episode] = await db.$queryRaw<Episode[]>`
        select m.post_id, m.media_id ${audible(feed.user_id, Prisma.sql`c.id = ${feed.creator_id}::uuid and a.id = ${mediaId.data}::uuid`)}
        limit 1`;
      if (!episode) throw notFound();
      const media = await db.media_assets.findUniqueOrThrow({ where: { id: episode.media_id } });
      reply.header('cache-control', 'private, no-store').header('x-robots-tag', 'noindex');
      // Ein unterschriebener Link gilt nur für GET. Apps fragen vorher oft nach der Grösse. Bei einem leeren Strom
      // bleibt unsere Angabe dazu stehen.
      if (request.method === 'HEAD')
        return reply
          .header('content-length', Number(media.size_bytes))
          .header('accept-ranges', 'bytes')
          .type(feedAudioType(media.mime_type))
          .send(Readable.from([]));
      await countNetwork(feed.id, request.ip);
      return reply.redirect(
        await storage.downloadUrl({
          key: media.storage_key!,
          type: feedAudioType(media.mime_type),
          expiresIn: LINK_SECONDS,
        }),
      );
    },
  );

  /** Wer den Link weitergibt, fällt durch viele Anschlüsse auf. Die ersten des Tages hören weiter. */
  async function countNetwork(feedId: string, ip: string) {
    const key = `podcast-networks:${feedId}`;
    const network = ipKey(ip);
    if (await redis.sismember(key, network)) return;
    await rateLimit(redis, `podcast-network:${feedId}`, NETWORKS_MAX, DAY);
    await redis.multi().sadd(key, network).expire(key, DAY, 'NX').exec();
  }
}

/** Apple liest höchstens 4000 Zeichen. */
const notes = (blocks: Parameters<typeof textBlocks>[0]) =>
  textBlocks(blocks)
    .map(({ content }) => content.text)
    .join('\n\n')
    .slice(0, 4000);

const ending = ({ file_name }: media_assets) => /\.[a-z0-9]{1,5}$/i.exec(file_name)?.[0].toLowerCase() ?? '';
