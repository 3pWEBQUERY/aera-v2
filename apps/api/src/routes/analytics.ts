import { addDays } from '@aera/core/time';
import { z } from 'zod';
import { cohorts, postStats, RANGE_DAYS_MAX, requireRange, summary, today } from '../lib/analytics';
import { forumStats } from '../lib/forum-stats';
import { notFound } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const day = z.iso.date();

/** Auswertungen für den Creator (ST-3, V-8). */
export async function analyticsRoutes(app: App) {
  const { db } = app.ctx;
  const zoneOf = async (id: string) =>
    (await db.users.findUniqueOrThrow({ where: { id }, select: { time_zone: true } })).time_zone;

  app.get(
    '/analytics',
    {
      config: { access: 'user', team: ['finance'] },
      schema: { querystring: z.object({ from: day, to: day }) },
    },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const { from, to } = request.query;
      requireRange(from, to);
      return summary(db, { creatorId, zone: await zoneOf(userId), from, to });
    },
  );

  /** Wie lange Mitglieder bleiben, nach Eintrittsmonat (ST-7). */
  app.get('/analytics/cohorts', { config: { access: 'user', team: ['finance'] } }, async (request) => {
    const { creatorId, userId } = requireCreator(request);
    return { items: await cohorts(db, creatorId, await zoneOf(userId)) };
  });

  /** Was in den Foren läuft (FO-20). */
  app.get(
    '/analytics/forums',
    {
      config: { access: 'user', team: ['moderation'] },
      schema: { querystring: z.object({ from: day, to: day, forum_id: z.uuid().optional() }) },
    },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const { from, to, forum_id: forumId } = request.query;
      requireRange(from, to);
      if (
        forumId &&
        !(await db.forums.count({
          where: { id: forumId, creator_id: creatorId, kind: 'forum', deleted_at: null },
        }))
      )
        throw notFound();
      return forumStats(db, { creatorId, zone: await zoneOf(userId), from, to, forumId });
    },
  );

  app.get(
    '/posts/:postId/stats',
    {
      config: { access: 'user', team: ['editorial', 'finance'] },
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
}
