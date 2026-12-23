import { linkBlockContent, type LinkContent } from '@aera/core/link-page';
import { addDays, toLocal } from '@aera/core/time';
import { z } from 'zod';
import { requireRange } from '../lib/analytics';
import { addDaily, countable, STATS_ZONE } from '../lib/daily';
import { shownBlock, statsKey } from '../lib/link-page';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit, ipKey } from '../lib/rate-limit';
import { requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ blockId: z.uuid() });
const day = z.iso.date();
/** Höchstens so viele Versuche je Minute, bis ein Code stimmen muss. */
const CODE_TRIES = 10;

/** Klicks, gesperrte Links und Auswertung der Link-Seite (S-5, V-8). */
export async function linkPageRoutes(app: App) {
  const { db, redis } = app.ctx;

  const shown = (id: string) => shownBlock(db, id);
  const count = (creatorId: string, dimension: string) =>
    addDaily(db, creatorId, toLocal(new Date(), STATS_ZONE).day, 'links_clicks', dimension);
  const counts = (creatorId: string, auth: Auth | null, agent?: string) => countable(creatorId, auth, agent);

  app.post(
    '/link-blocks/:blockId/clicks',
    {
      config: { fromPages: true, perMinute: 120 },
      schema: { params, body: z.strictObject({ network: z.string().max(40).optional() }) },
    },
    async (request, reply) => {
      const block = await shown(request.params.blockId);
      const { network } = request.body;
      if (!counts(block.creator_id, request.auth, request.headers['user-agent']))
        return reply.code(204).send();
      const socials =
        block.kind === 'socials' ? (linkBlockContent.socials.parse(block.content).items ?? []) : [];
      const known = socials.some((item) => item.network === network);
      await count(block.creator_id, statsKey(block.pages, known ? `${block.id}/${network}` : block.id));
      return reply.code(204).send();
    },
  );

  /** Gibt die Adresse eines gesperrten Links heraus, sobald die Bedingung stimmt. */
  app.post(
    '/link-blocks/:blockId/open',
    {
      config: { fromPages: true },
      schema: {
        params,
        body: z.strictObject({ code: z.string().trim().max(100).optional(), adult: z.boolean().optional() }),
      },
    },
    async (request) => {
      const block = await shown(request.params.blockId);
      if (block.kind !== 'link') throw notFound();
      const { url, lock, code } = block.content as LinkContent<'link'>;
      const { creator_id } = block;
      if (lock === 'code') {
        await rateLimit(redis, `link-code:${block.id}:${ipKey(request.ip)}`, CODE_TRIES, 60);
        if (request.body.code?.toLowerCase() !== code?.toLowerCase())
          throw invalidField('code', 'wrong_code', 'Dieser Code stimmt nicht');
      }
      if (lock === 'age' && !request.body.adult)
        throw invalidField('adult', 'required', 'Das Alter ist nicht bestätigt');
      if (lock === 'follow') {
        const user_id = request.auth?.userId;
        const follows =
          user_id && (await db.follows.count({ where: { creator_id, user_id, unfollowed_at: null } }));
        if (!follows) throw new Problem(403, 'follow_required', 'Dieser Link ist für Follower');
      }
      if (counts(creator_id, request.auth, request.headers['user-agent']))
        await count(creator_id, statsKey(block.pages, block.id));
      return { url };
    },
  );

  app.get(
    '/link-page/stats',
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ from: day, to: day, slug: z.string().max(40).default('') }) },
    },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { from, to } = request.query;
      requireRange(from, to);
      const page = await db.pages.findUnique({
        where: { creator_id_kind_slug: { creator_id: creatorId, kind: 'links', slug: request.query.slug } },
      });
      if (!page) throw notFound();
      const mark = statsKey(page);
      const all = await db.analytics_daily.findMany({
        where: {
          creator_id: creatorId,
          metric: { in: ['links_views', 'links_clicks', 'links_devices'] },
          day: { gte: new Date(from), lt: new Date(addDays(to, 1)) },
        },
      });
      const rows = all.flatMap((row) => {
        if (mark ? !row.dimension.startsWith(mark) : row.dimension.includes('|')) return [];
        return [{ ...row, dimension: row.dimension.slice(mark.length) }];
      });
      const sum = (metric: string, key: (row: (typeof rows)[number]) => string) => {
        const sums = new Map<string, number>();
        for (const row of rows.filter((r) => r.metric === metric))
          sums.set(key(row), (sums.get(key(row)) ?? 0) + Number(row.value));
        return [...sums].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, count: value }));
      };
      const total = (list: { count: number }[]) => list.reduce((all, row) => all + row.count, 0);
      const iso = (row: { day: Date }) => row.day.toISOString().slice(0, 10);
      const [views, clicks] = [
        sum('links_views', (r) => r.dimension),
        sum('links_clicks', (r) => r.dimension),
      ];
      const series = (metric: string, name: string) =>
        sum(metric, iso).map(({ key, count }) => ({ day: key, metric: name, value: count }));
      return {
        from,
        to,
        views: total(views),
        clicks: total(clicks),
        series: [...series('links_views', 'views'), ...series('links_clicks', 'clicks')],
        views_by_source: views,
        views_by_device: sum('links_devices', (r) => r.dimension),
        clicks_by_block: sum('links_clicks', (r) => r.dimension.split('/')[0]!),
        clicks_by_network: clicks
          .filter(({ key }) => key.includes('/'))
          .map(({ key, count }) => ({ key: key.split('/')[1]!, count })),
      };
    },
  );
}
