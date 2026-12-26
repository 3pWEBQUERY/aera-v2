import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { Prisma, type DbLike } from '@aera/db';
import { commentCounts } from './comments';
import { invalidField } from './problem';

export interface Range {
  creatorId: string;
  zone: string;
  /** Erster und letzter Tag in der Zeitzone des Kontos. */
  from: string;
  to: string;
}
const DAY = 24 * 3600 * 1000;
export const RANGE_DAYS_MAX = 400;

export function requireRange(from: string, to: string) {
  const days = (Date.parse(to) - Date.parse(from)) / DAY;
  if (days < 0) throw invalidField('to', 'before_start', 'Das Ende liegt vor dem Anfang');
  if (days > RANGE_DAYS_MAX)
    throw invalidField('from', 'too_long', `Höchstens ${RANGE_DAYS_MAX} Tage auf einmal`);
}
export const today = (zone: string) => toLocal(new Date(), zone).day;

/** Zeitpunkte, zwischen denen der Zeitraum liegt; das Ende zählt nicht mehr dazu. */
export const bounds = ({ from, to, zone }: Range) => ({
  start: fromLocal(from, '00:00', zone),
  end: fromLocal(addDays(to, 1), '00:00', zone),
});

/** Bezahltes nach Rückerstattungen und vor Gebühren, mit Art und Herkunft des Kaufs. */
export const revenue = (range: Range) => {
  const { start, end } = bounds(range);
  return Prisma.sql`
    select p.currency::text as currency, (p.paid_at at time zone ${range.zone})::date::text as day,
      p.gross_minor - coalesce((
        select sum(r.amount_minor) from refunds r where r.payment_id = p.id and r.status = 'succeeded'
      ), 0) as amount,
      coalesce(i.kind, 'subscription') as kind, i.post_id,
      lower(coalesce(o.utm ->> 'utm_source', s.utm ->> 'utm_source', l.utm_source, l.label, 'direct')) as source
    from payments p
    left join orders o on o.id = p.order_id
    left join lateral (select kind, post_id from order_items where order_id = o.id limit 1) i on true
    left join subscriptions s on s.id = p.subscription_id
    left join tracking_links l on l.id = coalesce(o.tracking_link_id, s.tracking_link_id)
    where p.creator_id = ${range.creatorId}::uuid and p.status in ('succeeded', 'partially_refunded')
      and p.paid_at >= ${start} and p.paid_at < ${end}`;
};

interface Sum {
  key: string;
  currency: string;
  amount: bigint;
}
/** Fasst Beträge je Schlüssel zusammen, je Währung ein Betrag. Die grössten stehen vorn. */
function named(rows: Sum[], label: (key: string) => string = (key) => key) {
  const list = new Map<
    string,
    { key: string; label: string; amount: { amount_minor: number; currency: string }[] }
  >();
  for (const { key, currency, amount } of rows) {
    const entry = list.get(key) ?? { key, label: label(key), amount: [] };
    entry.amount.push({ amount_minor: Number(amount), currency });
    list.set(key, entry);
  }
  return [...list.values()];
}
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10_000) : null);

/** Kennzahlen eines Zeitraums (ST-3), direkt aus Zahlungen, Mitgliedschaften und gezählten Aufrufen. */
export async function summary(db: DbLike, range: Range) {
  const { creatorId, from, to } = range;
  const { start, end } = bounds(range);
  const by = (column: Prisma.Sql) => db.$queryRaw<Sum[]>`
    select ${column}::text as key, currency, sum(amount)::bigint as amount from (${revenue(range)}) sales
    where ${column} is not null group by 1, 2 order by 3 desc, 1`;
  const [
    balances,
    members,
    rescued,
    cases,
    reasons,
    byKind,
    bySource,
    byPost,
    byDay,
    joined,
    visits,
    views,
    active,
  ] = await Promise.all([
    // Der erste Tagesstand schliesst alle früheren Änderungen ein.
    db.$queryRaw<{ currency: string; day: string; amount: bigint }[]>`
        select currency, day, sum(delta) over (partition by currency order by day)::bigint as amount
        from (
          select s.currency::text as currency,
            greatest((e.occurred_at at time zone ${range.zone})::date, ${from}::date)::text as day,
            sum(e.mrr_delta_minor) as delta
          from subscription_events e join subscriptions s on s.id = e.subscription_id
          where e.creator_id = ${creatorId}::uuid and e.occurred_at < ${end}
          group by 1, 2 having sum(e.mrr_delta_minor) <> 0
        ) changes order by currency, day`,
    db.$queryRaw<{ day: string | null; before: number; started: number; canceled: number; lost: number }[]>`
        with life as (
          select subscription_id,
            min(occurred_at) filter (where type = 'started') as started,
            min(occurred_at) filter (where type = 'canceled') as canceled
          from subscription_events where creator_id = ${creatorId}::uuid group by 1
        )
        select
          case when canceled >= ${start} and canceled < ${end}
            then (canceled at time zone ${range.zone})::date::text end as day,
          count(*) filter (where started < ${start} and (canceled is null or canceled >= ${start}))::int as before,
          count(*) filter (where started >= ${start} and started < ${end})::int as started,
          count(*) filter (where canceled >= ${start} and canceled < ${end})::int as canceled,
          count(*) filter (where started < ${start} and canceled >= ${start} and canceled < ${end})::int as lost
        from life group by 1 order by 1`,
    db.$queryRaw<{ day: string; currency: string; value: number; amount: bigint }[]>`
        select (paid_at at time zone ${range.zone})::date::text as day, currency::text as currency,
          count(*)::int as value, sum(gross_minor)::bigint as amount from payments
        where creator_id = ${creatorId}::uuid and is_recovered and status in ('succeeded', 'partially_refunded')
          and paid_at >= ${start} and paid_at < ${end}
        group by 1, 2 order by 2`,
    db.dunning_cases.groupBy({
      by: ['status'],
      where: { creator_id: creatorId, closed_at: { gte: start, lt: end } },
      _count: true,
    }),
    db.cancellation_feedback.groupBy({
      by: ['reason'],
      where: { creator_id: creatorId, accepted: false, created_at: { gte: start, lt: end } },
      _count: true,
    }),
    by(Prisma.sql`kind`),
    by(Prisma.sql`source`),
    by(Prisma.sql`post_id`),
    by(Prisma.sql`day`),
    db.$queryRaw<{ day: string; value: number }[]>`
        select (occurred_at at time zone ${range.zone})::date::text as day, count(*)::int as value
        from subscription_events
        where creator_id = ${creatorId}::uuid and type = 'started' and occurred_at >= ${start} and occurred_at < ${end}
        group by 1`,
    db.$queryRaw<{ day: string; source: string; value: number }[]>`
        select day::text as day, dimension as source, value::int as value from analytics_daily
        where creator_id = ${creatorId}::uuid and metric = 'visits' and day between ${from}::date and ${to}::date`,
    db.$queryRaw<{ day: string; value: number }[]>`
        select day::text as day, sum(views)::int as value from post_stats_daily
        where creator_id = ${creatorId}::uuid and day between ${from}::date and ${to}::date group by 1`,
    // Überlappende Abos je Person vereinen. Nur Bestandsänderungen lesen, auch im Jahresverlauf.
    db.$queryRaw<{ day: string; value: number }[]>`
        with life as (
          select s.user_id, min(e.occurred_at) filter (where e.type = 'started') as started,
            min(e.occurred_at) filter (where e.type = 'canceled') as canceled
          from subscription_events e join subscriptions s on s.id = e.subscription_id
          where e.creator_id = ${creatorId}::uuid group by e.subscription_id, s.user_id
        ), spans as (
          select unnest(range_agg(daterange(
            greatest((started at time zone ${range.zone})::date, ${from}::date),
            least((canceled at time zone ${range.zone})::date, ${to}::date + 1)
          ))) as span from life
          where started < ${end} and (canceled is null or (canceled >= ${start} and canceled > started))
          group by user_id
        ), changes as (
          select lower(span) as day, 1 as delta from spans
          union all select upper(span), -1 from spans
        )
        select day::text as day, sum(sum(delta)) over (order by day)::int as value
        from changes where day <= ${to}::date group by day having sum(delta) <> 0`,
  ]);
  const top = named(byPost).slice(0, 5);
  const posts = await db.posts.findMany({
    where: { id: { in: top.map((p) => p.key) } },
    select: { id: true, title: true },
  });
  const count = (status: string) => cases.find((c) => c.status === status)?._count ?? 0;
  const total = <T extends { value: number }>(rows: T[], key: (row: T) => string) => {
    const sums = new Map<string, number>();
    for (const row of rows) sums.set(key(row), (sums.get(key(row)) ?? 0) + row.value);
    return [...sums].sort((a, b) => b[1] - a[1]);
  };
  const mrr = new Map(balances.map((row) => [row.currency, Number(row.amount)]));
  const recovered = new Map<string, number>();
  for (const row of rescued)
    recovered.set(row.currency, (recovered.get(row.currency) ?? 0) + Number(row.amount));
  const opening = members.reduce((sum, row) => sum + row.before, 0);
  let lost = 0;
  const churn = members.flatMap(({ day, lost: n }) => {
    if (!day || !n) return [];
    lost += n;
    return [{ day, metric: 'churn_bps', value: share(lost, opening)!, currency: null }];
  });
  return {
    from,
    to,
    mrr: [...mrr]
      .filter(([, amount]) => amount !== 0)
      .map(([currency, amount_minor]) => ({ currency, amount_minor })),
    churn_bps: share(lost, opening),
    new_members: members.reduce((sum, row) => sum + row.started, 0),
    canceled_members: members.reduce((sum, row) => sum + row.canceled, 0),
    recovered_payments: rescued.reduce((sum, row) => sum + row.value, 0),
    recovered_amount: [...recovered].map(([currency, amount_minor]) => ({ currency, amount_minor })),
    recovery_rate_bps: share(count('recovered'), count('recovered') + count('lost')),
    revenue_by_kind: named(byKind),
    revenue_by_source: named(bySource),
    visits_by_source: total(visits, (v) => v.source).map(([key, value]) => ({
      key,
      count: value,
    })),
    top_posts: top.map((p) => ({ ...p, label: posts.find((x) => x.id === p.key)?.title ?? '' })),
    cancellation_reasons: reasons
      .map((r) => ({ key: r.reason, count: r._count }))
      .sort((a, b) => b.count - a.count),
    // Bei Beständen und Kündigungsrate gilt der letzte Stand bis zur nächsten Änderung.
    series: [
      ...byDay.map((r) => ({ day: r.key, metric: 'revenue', value: Number(r.amount), currency: r.currency })),
      ...joined.map((r) => ({ ...r, metric: 'new_members', currency: null })),
      ...total(visits, (v) => v.day).map(([day, value]) => ({
        day,
        metric: 'visits',
        value,
        currency: null,
      })),
      ...views.map((r) => ({ ...r, metric: 'post_views', currency: null })),
      ...active.map((r) => ({ ...r, metric: 'active_members', currency: null })),
      ...balances.map(({ day, currency, amount }) => ({
        day,
        currency,
        metric: 'mrr',
        value: Number(amount),
      })),
      ...churn,
      ...total(rescued, (v) => v.day).map(([day, value]) => ({
        day,
        metric: 'recovered_payments',
        value,
        currency: null,
      })),
    ].sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** Aufrufe, Käufe und Umsatz eines Beitrags (V-8). Der Kaufanteil rechnet mit allen, die nur die Vorschau sahen. */
export async function postStats(db: DbLike, range: Range, postId: string) {
  const [views, sales] = await Promise.all([
    db.post_stats_daily.groupBy({
      by: ['source'],
      where: { post_id: postId, day: { gte: new Date(range.from), lte: new Date(range.to) } },
      _sum: { views: true, preview_views: true },
    }),
    db.$queryRaw<{ source: string; currency: string; amount: bigint; purchases: number }[]>`
      select source, currency, sum(amount)::bigint as amount, count(*)::int as purchases
      from (${revenue(range)}) sales where post_id = ${postId}::uuid group by 1, 2 order by 2`,
  ]);
  const sum = (values: (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
  const preview_views = sum(views.map((v) => v._sum.preview_views));
  const purchases = sum(sales.map((s) => s.purchases));
  const revenueBy = new Map<string, number>();
  for (const s of sales) revenueBy.set(s.currency, (revenueBy.get(s.currency) ?? 0) + Number(s.amount));
  return {
    views: sum(views.map((v) => v._sum.views)),
    preview_views,
    purchases,
    conversion_bps: preview_views ? Math.min(10_000, share(purchases, preview_views)!) : null,
    revenue: [...revenueBy].map(([currency, amount_minor]) => ({ currency, amount_minor })),
    sources: [...new Set([...views.map((v) => v.source), ...sales.map((s) => s.source)])]
      .map((source) => ({
        source,
        views: views.find((v) => v.source === source)?._sum.views ?? 0,
        purchases: sum(sales.filter((s) => s.source === source).map((s) => s.purchases)),
      }))
      .sort((a, b) => b.views - a.views || b.purchases - a.purchases),
  };
}

/** Aufrufe, Likes und Kommentare je Beitrag seit dem Erscheinen, für die Liste im Studio. */
export async function postCounts(db: DbLike, ids: string[]) {
  const where = { post_id: { in: ids } };
  const [views, likes, comments] = await Promise.all([
    db.post_stats_daily.groupBy({ by: ['post_id'], where, _sum: { views: true } }),
    db.reactions.groupBy({ by: ['post_id'], where, _count: { _all: true } }),
    commentCounts(db, ids),
  ]);
  const viewsOf = new Map(views.map((v) => [v.post_id, v._sum.views ?? 0]));
  const likesOf = new Map(likes.map((l) => [l.post_id, l._count._all]));
  return (id: string) => ({
    views: viewsOf.get(id) ?? 0,
    likes: likesOf.get(id) ?? 0,
    comments: comments.get(id) ?? 0,
  });
}

/** So viele Monate nach dem Eintritt zeigt die Kohorten-Auswertung. */
export const COHORT_MONTHS = 12;

/**
 * Wie lange Mitglieder bleiben, nach dem Monat ihres ersten Eintritts (ST-7). Gezählt werden Personen: Wer geht und
 * wiederkommt, bleibt in seinem ersten Monat. Jede Person wird genau n Monate nach ihrem eigenen Eintritt geprüft; ein
 * Wert erscheint darum erst, wenn der ganze Monat so lange her ist.
 */
export async function cohorts(db: DbLike, creatorId: string, zone: string, now = new Date()) {
  const people = Prisma.sql`
    life as (
      select s.user_id, e.subscription_id,
        min(e.occurred_at) filter (where e.type = 'started') as started,
        min(e.occurred_at) filter (where e.type = 'canceled') as canceled
      from subscription_events e join subscriptions s on s.id = e.subscription_id
      where e.creator_id = ${creatorId}::uuid group by 1, 2
    ),
    people as (
      select user_id, min(started) as joined, date_trunc('month', min(started) at time zone ${zone}) as month
      from life where started is not null group by 1
      having min(started) at time zone ${zone} >=
        date_trunc('month', ${now}::timestamptz at time zone ${zone}) - make_interval(months => ${COHORT_MONTHS}::int)
    )`;
  const [rows, revenue] = await Promise.all([
    db.$queryRaw<{ month: string; step: number; members: number; stayed: number }[]>`
      with ${people}
      select to_char(p.month, 'YYYY-MM') as month, n as step, count(*)::int as members,
        count(*) filter (where exists (
          select 1 from life l where l.user_id = p.user_id
            and l.started <= p.joined + make_interval(months => n)
            and (l.canceled is null or l.canceled > p.joined + make_interval(months => n))
        ))::int as stayed
      from people p cross join generate_series(0, ${COHORT_MONTHS}::int) n
      where (p.month + make_interval(months => n + 1)) at time zone ${zone} <= ${now} or n = 0
      group by 1, 2 order by 1 desc, 2`,
    db.$queryRaw<{ month: string; currency: string; amount: bigint }[]>`
      with ${people}
      select to_char(p.month, 'YYYY-MM') as month, pay.currency::text as currency,
        sum(pay.gross_minor - coalesce((
          select sum(r.amount_minor) from refunds r where r.payment_id = pay.id and r.status = 'succeeded'
        ), 0))::bigint as amount
      from people p join payments pay on pay.user_id = p.user_id and pay.creator_id = ${creatorId}::uuid
      where pay.subscription_id is not null and pay.status in ('succeeded', 'partially_refunded')
      group by 1, 2 order by 1, 2`,
  ]);
  return [...new Set(rows.map((r) => r.month))].map((month) => {
    const steps = rows.filter((r) => r.month === month);
    return {
      month,
      members: steps[0]!.members,
      retained: steps.slice(1).map((r) => r.stayed),
      revenue: revenue
        .filter((r) => r.month === month)
        .map(({ currency, amount }) => ({ currency, amount_minor: Number(amount) })),
    };
  });
}
