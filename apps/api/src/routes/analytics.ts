import { sourceOf } from '@aera/core/sources';
import { addDays } from '@aera/core/time';
import { z } from 'zod';
import { countVisit, postStats, RANGE_DAYS_MAX, requireRange, summary, today } from '../lib/analytics';
import { postInclude, readable } from '../lib/posts';
import { notFound } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const day = z.iso.date();
const visit = z.strictObject({
  path: z.string().max(300),
  referrer: z.string().max(2000).optional(),
  utm: z.object({ source: z.string().max(200).optional() }).optional(),
  tracking_code: z.string().max(60).optional(),
  post_id: z.uuid().optional(),
});

/** Auswertungen für den Creator (ST-3, V-8) und das Zählen von Aufrufen. */
export async function analyticsRoutes(app: App) {
  const { db, env } = app.ctx;
  const zoneOf = async (id: string) =>
    (await db.users.findUniqueOrThrow({ where: { id }, select: { time_zone: true } })).time_zone;

  app.get(
    '/analytics',
    { config: { access: 'user' }, schema: { querystring: z.object({ from: day, to: day }) } },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const { from, to } = request.query;
      requireRange(from, to);
      return summary(db, { creatorId, zone: await zoneOf(userId), from, to });
    },
  );

  app.get(
    '/posts/:postId/stats',
    {
      config: { access: 'user' },
      schema: {
        params: z.object({ postId: z.uuid() }),
        querystring: z.object({ from: day.optional(), to: day.optional() }),
      },
    },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const { postId: id } = request.params;
      if (!(await db.posts.count({ where: { id, creator_id: creatorId, deleted_at: null } })))
        throw notFound();
      const zone = await zoneOf(userId);
      const to = request.query.to ?? today(zone);
      const from = request.query.from ?? addDays(to, -RANGE_DAYS_MAX);
      requireRange(from, to);
      return postStats(db, { creatorId, zone, from, to }, id);
    },
  );

  app.post('/visits', { config: { fromPages: true }, schema: { body: visit } }, async (request, reply) => {
    const { path, referrer, utm, tracking_code, post_id } = request.body;
    const handle = /^\/c\/([a-z0-9-]+)/.exec(path)?.[1];
    const creator = handle && (await db.creators.findUnique({ where: { handle } }));
    if (!creator || creator.status !== 'published') throw notFound();
    // Eigene Aufrufe sagen nichts über Fans.
    if (request.auth?.creatorId === creator.id) return reply.code(204).send();
    const post = post_id
      ? await db.posts.findFirst({
          where: { id: post_id, creator_id: creator.id, status: 'published', deleted_at: null },
          include: postInclude,
        })
      : null;
    if (post_id && !post) throw notFound();
    const link =
      tracking_code &&
      (await db.tracking_links.findFirst({ where: { code: tracking_code, creator_id: creator.id } }));
    const source = sourceOf(
      { utmSource: (link && (link.utm_source ?? link.label)) || utm?.source, referrer },
      new URL(env.WEB_ORIGIN).hostname,
    );
    const viewer = { kind: 'user' as const, userId: request.auth?.userId ?? null };
    await countVisit(
      db,
      creator.id,
      await zoneOf(creator.owner_user_id),
      source,
      post
        ? { id: post.id, preview: !(await readable(db, creator, [post], viewer)).has(post.id) }
        : undefined,
    );
    return reply.code(204).send();
  });
}
