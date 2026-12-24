import type { MemberFilter } from '@aera/core/members';
import { Prisma } from '../generated/client';
import type { DbLike } from './index';

/** Tage zählen wie die übrigen Tageswerte in dieser Zeitzone. */
const today = Prisma.sql`(now() at time zone 'Europe/Zurich')::date`;
/** So lange bleiben die Tage gespeichert. Der Vergleich braucht davon zweimal vier Wochen. */
export const ACTIVITY_DAYS = 90;

/** Hält fest, dass jemand heute da war. Zählt nur, solange eine Mitgliedschaft läuft (B-7). */
export const recordActivity = (db: DbLike, creatorId: string, userId: string) => db.$executeRaw`
  insert into member_activity (creator_id, user_id, day)
  select ${creatorId}::uuid, ${userId}::uuid, ${today}
  where exists (select from subscriptions where creator_id = ${creatorId}::uuid and user_id = ${userId}::uuid
    and status in ('active', 'past_due'))
  on conflict do nothing`;

/**
 * Wer in den letzten vier Wochen höchstens halb so oft da war wie in den vier davor oder gar nicht mehr kommt. Unter
 * drei Tagen sagt der Vergleich nichts aus.
 */
const fading = (creatorId: string) => Prisma.sql`
  select user_id from member_activity
  where creator_id = ${creatorId}::uuid and day > ${today} - ${ACTIVITY_DAYS}::int
  group by user_id
  having (count(*) filter (where day > ${today} - 28) = 0 and count(*) >= 3)
    or (count(*) filter (where day <= ${today} - 28 and day > ${today} - 56) >= 3
      and count(*) filter (where day > ${today} - 28) * 2
        <= count(*) filter (where day <= ${today} - 28 and day > ${today} - 56))`;

/**
 * Wer folgt, eine Mitgliedschaft hat oder hatte oder gerade Zugang besitzt. Es zählt die laufende Mitgliedschaft vor der
 * beendeten. Die E-Mail-Adresse sieht der Creator nur bei Mitgliedern und bei Followern, die E-Mails zugestimmt haben.
 */
export const people = (creatorId: string) => Prisma.sql`
  select u.id as user_id, u.display_name as name, p.since as member_since,
    case when s.status is not null or f.email_opt_in_at is not null then u.email::text end as email,
    coalesce(s.status, 'follower') as status,
    case when s.status in ('active', 'past_due', 'paused') then s.tier_id else coalesce(m.tier_id, s.tier_id) end as tier_id,
    coalesce(n.months, 0)::int as months,
    coalesce(s.status = 'active' and not s.cancel_at_period_end and a.user_id is not null, false) as at_risk
  from (
    select user_id, min(since) as since from (
      select user_id, created_at as since from follows
        where creator_id = ${creatorId}::uuid and unfollowed_at is null
      union all
      select user_id, created_at from subscriptions
        where creator_id = ${creatorId}::uuid and status <> 'incomplete'
      union all
      select user_id, created_at from entitlements
        where creator_id = ${creatorId}::uuid and revoked_at is null and (ends_at is null or ends_at > now())
    ) every group by user_id
  ) p
  join users u on u.id = p.user_id and u.status <> 'deleted'
  left join follows f on f.creator_id = ${creatorId}::uuid and f.user_id = u.id and f.unfollowed_at is null
  left join lateral (
    select status, tier_id, cancel_at_period_end from subscriptions
    where creator_id = ${creatorId}::uuid and user_id = u.id and status <> 'incomplete'
    order by array_position(array['active', 'past_due', 'paused', 'canceled'], status), created_at desc limit 1
  ) s on true
  left join (${fading(creatorId)}) a on a.user_id = u.id
  left join lateral (
    select resource_id as tier_id from entitlements
    where creator_id = ${creatorId}::uuid and user_id = u.id and resource_type = 'tier' and source_type in ('manual', 'gift')
      and revoked_at is null and (ends_at is null or ends_at > now())
    order by created_at desc limit 1
  ) m on true
  left join lateral (
    select sum(extract(year from span) * 12 + extract(month from span) + 1) as months
    from (
      select age(coalesce(ended_at, now()) - interval '1 second', created_at) as span from subscriptions
      where creator_id = ${creatorId}::uuid and user_id = u.id and status <> 'incomplete'
    ) spans
  ) n on true`;

/** Einzelkäufe dieses Fans, die nicht ganz erstattet sind. */
const bought = (creatorId: string, only: Prisma.Sql) => Prisma.sql`exists (
  select from orders o join order_items i on i.order_id = o.id
  where o.creator_id = ${creatorId}::uuid and o.user_id = people.user_id
    and o.status in ('paid', 'partially_refunded') and ${only})`;

/** Bedingung zur Auswahl über `people`. */
export const matching = (creatorId: string, filter: MemberFilter) => {
  const { status, tier_id, min_months, at_risk, purchase, product_id, query } = filter;
  const text = `%${query?.replace(/[\\%_]/g, '\\$&')}%`;
  const single = bought(creatorId, Prisma.sql`i.kind <> 'tip'`);
  return Prisma.join(
    [
      Prisma.sql`true`,
      ...(status ? [Prisma.sql`people.status = ${status}`] : []),
      ...(tier_id ? [Prisma.sql`people.tier_id = ${tier_id}::uuid`] : []),
      ...(min_months ? [Prisma.sql`people.months >= ${min_months}`] : []),
      ...(at_risk ? [Prisma.sql`people.at_risk`] : []),
      ...(purchase ? [purchase === 'any' ? single : Prisma.sql`not ${single}`] : []),
      ...(product_id ? [bought(creatorId, Prisma.sql`i.product_id = ${product_id}::uuid`)] : []),
      ...(query ? [Prisma.sql`(people.name ilike ${text} or people.email ilike ${text})`] : []),
    ],
    ' and ',
  );
};
