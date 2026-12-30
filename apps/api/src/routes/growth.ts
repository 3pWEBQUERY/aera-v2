import {
  cleanUtm,
  LINK_LABEL_MAX,
  LINK_PARAM,
  targetPath,
  TRACKING_LINKS_MAX,
  trafficSource,
  UTM_KEYS,
} from '@aera/core/source';
import { deviceOf } from '@aera/core/link-page';
import { addDays, toLocal } from '@aera/core/time';
import type { DbLike, tracking_links } from '@aera/db';
import { recordActivity } from '@aera/db/members';
import { z } from 'zod';
import { editing, findPublicCreator } from '../lib/creators';
import { addDaily, countable, STATS_ZONE } from '../lib/daily';
import { statsKey } from '../lib/link-page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { readable } from '../lib/posts';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit, ipKey } from '../lib/rate-limit';
import { newCode } from '../lib/short-code';
import { siteUrl } from '../lib/site-url';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const utm = z
  .string()
  .max(200)
  .optional()
  .transform((v) => cleanUtm(v ?? '') || null);
const linkInput = z.strictObject({
  label: z.string().trim().min(1).max(LINK_LABEL_MAX),
  target_path: targetPath.default('/'),
  utm_source: utm,
  utm_medium: utm,
  utm_campaign: utm,
});
const text = z.string().max(200).optional().catch(undefined);
const visit = z.strictObject({
  handle: z.string().max(60),
  referrer: z.string().max(2000).optional(),
  utm: z.object({ utm_source: text }).optional(),
  tracking_code: z.string().max(40).optional(),
  post_id: z.uuid().optional(),
  /** Aufruf der Link-Seite; sie zählt zusätzlich für sich. */
  page: z.enum(['links', 'football', 'social']).optional(),
  first_in_tab: z.boolean().optional(),
  book: z.uuid().optional(),
  slug: z.string().max(40).default(''),
});

/** Mehr verschiedene Kanäle an einem Tag sind erfunden; der Rest zählt gesammelt. */
const SOURCES_PER_DAY = 100;
const OTHER = 'other';
/** Vom Klick auf einer Seite des Creators, nicht von aussen. */
const INTERNAL = 'page';

/** Klicks, Käufe und Umsatz je Kurzlink. Umsatz ist, was Fans ohne Steuer bezahlt und nicht zurückbekommen haben. */
async function results(db: DbLike, creatorId: string, ids: string[]) {
  const [clicks, purchases, revenue] = await Promise.all([
    db.analytics_daily.groupBy({
      by: ['dimension'],
      where: { creator_id: creatorId, metric: 'link_clicks', dimension: { in: ids } },
      _sum: { value: true },
    }),
    db.$queryRaw<{ id: string; count: bigint }[]>`
      select tracking_link_id as id, count(*) as count from (
        select tracking_link_id from orders where creator_id = ${creatorId}::uuid and paid_at is not null
        union all
        select tracking_link_id from subscriptions where creator_id = ${creatorId}::uuid and status <> 'incomplete'
      ) bought where tracking_link_id = any(${ids}::uuid[]) group by 1`,
    db.$queryRaw<{ id: string; currency: string; amount: bigint }[]>`
      select coalesce(o.tracking_link_id, s.tracking_link_id) as id, p.currency,
             sum(p.gross_minor - p.tax_minor - coalesce(r.amount, 0))::bigint as amount
      from payments p
      left join orders o on o.id = p.order_id
      left join subscriptions s on s.id = p.subscription_id
      left join lateral (select sum(amount_minor) as amount from refunds
                         where payment_id = p.id and status = 'succeeded') r on true
      where p.creator_id = ${creatorId}::uuid and p.status in ('succeeded', 'partially_refunded')
        and coalesce(o.tracking_link_id, s.tracking_link_id) = any(${ids}::uuid[])
      group by 1, 2 order by 2`,
  ]);
  return (id: string) => ({
    clicks: Number(clicks.find((row) => row.dimension === id)?._sum.value ?? 0),
    purchases: Number(purchases.find((row) => row.id === id)?.count ?? 0),
    revenue: revenue
      .filter((row) => row.id === id)
      .map((row) => ({ amount_minor: Number(row.amount), currency: row.currency.trim() })),
  });
}

/** Kurzlinks und Herkunft der Besuche (W-3). */
export async function growthRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const view = (link: tracking_links, of: Awaited<ReturnType<typeof results>>) => ({
    id: link.id,
    code: link.code,
    url: `${env.WEB_ORIGIN}/l/${link.code}`,
    label: link.label,
    target_path: link.target_path,
    utm_source: link.utm_source,
    utm_medium: link.utm_medium,
    utm_campaign: link.utm_campaign,
    ...of(link.id),
  });

  app.get(
    '/tracking-links',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.tracking_links.findMany({
        where: { ...where, creator_id: creatorId, archived_at: null },
        ...args,
      });
      const slugs = rows.flatMap(({ target_path }) =>
        target_path.startsWith('/beitrag/') ? [target_path.slice('/beitrag/'.length)] : [],
      );
      const [of, posts] = await Promise.all([
        results(
          db,
          creatorId,
          rows.map((row) => row.id),
        ),
        slugs.length
          ? db.posts.findMany({
              where: { creator_id: creatorId, status: 'published', slug: { in: slugs }, deleted_at: null },
              select: { slug: true, title: true },
            })
          : [],
      ]);
      const titles = new Map(posts.map((post) => [`/beitrag/${post.slug}`, post.title]));
      return page(rows, request.query.limit, (row) => ({
        ...view(row, of),
        target_title: titles.get(row.target_path),
      }));
    },
  );

  app.post(
    '/tracking-links',
    { config: { access: 'user' }, schema: { body: linkInput } },
    async (request, reply) => {
      const link = await editing(request, async (tx, { id: creator_id }) => {
        const slug = request.body.target_path.match(/^\/beitrag\/(.+)$/)?.[1];
        if (slug && !(await tx.posts.count({ where: { creator_id, slug, deleted_at: null } })))
          throw invalidField('target_path', 'not_found', 'Diesen Beitrag gibt es nicht');
        const active = await tx.tracking_links.count({ where: { creator_id, archived_at: null } });
        if (active >= TRACKING_LINKS_MAX)
          throw new Problem(409, 'too_many_links', `Höchstens ${TRACKING_LINKS_MAX} Kurzlinks auf einmal`);
        return tx.tracking_links.create({ data: { ...request.body, creator_id, code: newCode() } });
      });
      return reply.code(201).send(view(link, await results(db, link.creator_id, [link.id])));
    },
  );

  app.delete(
    '/tracking-links/:linkId',
    { config: { access: 'user' }, schema: { params: z.object({ linkId: z.uuid() }) } },
    async (request, reply) => {
      const { count } = await db.tracking_links.updateMany({
        where: {
          id: request.params.linkId,
          creator_id: requireCreator(request).creatorId,
          archived_at: null,
        },
        data: { archived_at: new Date() },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );

  app.post(
    '/visits',
    { config: { fromPages: true, perMinute: 60 }, schema: { body: visit } },
    async (request, reply) => {
      const { handle, referrer, tracking_code, post_id } = request.body;
      const creator = await findPublicCreator(db, handle);
      const { auth } = request;
      const agent = request.headers['user-agent'];
      if (creator.status !== 'published' || !countable(creator.id, auth, agent))
        return reply.code(204).send();

      if (request.body.page === 'football') {
        const id = request.body.book;
        const now = new Date();
        if (
          id &&
          (await db.fm_books.count({
            where: {
              id,
              creator_id: creator.id,
              fm_studios: { enabled: true },
              fm_snapshots: { some: { withdrawn_at: null, release_at: { lte: now } } },
            },
          })) &&
          (await db.feature_flags.findUnique({ where: { key: 'football' } }))?.enabled
        ) {
          await addDaily(db, creator.id, toLocal(now, STATS_ZONE).day, 'fm_views', id);
        }
        return reply.code(204).send();
      }
      if (auth) await recordActivity(db, creator.id, auth.userId);

      const from = referrer && URL.canParse(referrer) ? new URL(referrer).origin : undefined;
      // Die Seite meldet den Aufruf selbst; kommt der Klick von derselben Adresse, war die Person schon da.
      const internal =
        from !== undefined && [env.WEB_ORIGIN, env.LINK_ORIGIN, request.headers.origin].includes(from);
      const link =
        !internal && tracking_code
          ? await db.tracking_links.findFirst({
              where: { code: tracking_code, creator_id: creator.id, archived_at: null },
            })
          : null;
      const { day } = toLocal(new Date(), STATS_ZONE);
      let source = internal
        ? INTERNAL
        : trafficSource({ utm_source: request.body.utm?.utm_source ?? link?.utm_source, referrer });
      if (!internal) {
        const today = { creator_id: creator.id, day: new Date(day), metric: 'visits' };
        const [known, count] = await Promise.all([
          db.analytics_daily.count({ where: { ...today, dimension: source } }),
          db.analytics_daily.count({ where: today }),
        ]);
        if (!known && count >= SOURCES_PER_DAY) source = OTHER;
        await addDaily(db, creator.id, day, 'visits', source);
      }
      await addDaily(db, creator.id, day, 'page_views');
      if (request.body.page === 'social') {
        await addDaily(db, creator.id, day, 'social_views', auth ? 'signed_in' : 'guest');
        if (!auth && request.body.first_in_tab) await addDaily(db, creator.id, day, 'social_visits', 'guest');
        if (auth) {
          const active = await db.follows.findUnique({
            where: { creator_id_user_id: { creator_id: creator.id, user_id: auth.userId } },
            select: { created_at: true, unfollowed_at: true },
          });
          // Nur den ersten Besuch eines noch folgenden Kontos am siebten Kalendertag zählen.
          // Ein kurzer Redis-Schlüssel verhindert Doppelzählungen ohne dauerhaftes Besuchsprotokoll.
          if (
            active &&
            !active.unfollowed_at &&
            toLocal(active.created_at, STATS_ZONE).day === addDays(day, -7)
          ) {
            const first = await redis.set(
              `social-d7:${day}:${creator.id}:${auth.userId}`,
              '1',
              'EX',
              25 * 3600,
              'NX',
            );
            if (first) await addDaily(db, creator.id, day, 'social_return', 'day7');
          }
        }
      }
      if (request.body.page === 'links') {
        const page = await db.pages.findUnique({
          where: {
            creator_id_kind_slug: { creator_id: creator.id, kind: 'links', slug: request.body.slug },
          },
        });
        if (page) {
          await addDaily(db, creator.id, day, 'links_views', statsKey(page, source));
          await addDaily(db, creator.id, day, 'links_devices', statsKey(page, deviceOf(agent)));
        }
      }
      if (link) await addDaily(db, creator.id, day, 'link_clicks', link.id);

      const post =
        post_id &&
        (await db.posts.findFirst({
          where: { id: post_id, creator_id: creator.id, status: 'published', deleted_at: null },
          select: { id: true, post_access_rules: true },
        }));
      if (post) {
        const open = await readable(db, creator, [post], { kind: 'user', userId: auth?.userId ?? null });
        const locked = open.has(post.id) ? 0 : 1;
        await db.$executeRaw`
          insert into post_stats_daily (creator_id, post_id, day, source, views, preview_views)
          values (${creator.id}::uuid, ${post.id}::uuid, ${day}::date, ${source}, 1, ${locked})
          on conflict (post_id, day, source) do update
          set views = post_stats_daily.views + 1, preview_views = post_stats_daily.preview_views + ${locked}`;
      }
      return reply.code(204).send();
    },
  );
}

/** «/l/abc» führt auf die Seite des Creators. Archivierte Links führen weiter dorthin, zählen aber nicht mehr. */
export async function shortLinkRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  app.get(
    '/l/:code',
    { schema: { params: z.object({ code: z.string().max(40) }) } },
    async (request, reply) => {
      await rateLimit(redis, `short-link:${ipKey(request.ip)}`, 120, 60);
      const link = await db.tracking_links.findUnique({
        where: { code: request.params.code },
        include: { creators: true },
      });
      if (!link || link.creators.status !== 'published') throw notFound();
      const url = new URL(await siteUrl(db, env.WEB_ORIGIN, link.creators));
      url.pathname = `${url.pathname.replace(/\/$/, '')}${link.target_path}`;
      for (const key of UTM_KEYS) if (link[key]) url.searchParams.set(key, link[key]);
      if (!link.archived_at) url.searchParams.set(LINK_PARAM, link.code);
      return reply.header('cache-control', 'no-store').redirect(url.href, 302);
    },
  );
}
