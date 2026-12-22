import type { MemberFilter, MemberStatus } from '@aera/core/members';
import { Prisma, type DbLike } from '@aera/db';
import { Problem } from './problem';

interface MemberRow {
  user_id: string;
  name: string | null;
  email: string | null;
  tier_id: string | null;
  status: MemberStatus;
  /** Zeitpunkt mit Mikrosekunden als Text, damit der Cursor genau trifft. */
  since: string;
  member_since: Date;
  months: number;
}

/**
 * Wer folgt, eine Mitgliedschaft hat oder hatte oder gerade Zugang besitzt. Es zählt die laufende Mitgliedschaft vor der
 * beendeten. Die E-Mail-Adresse sieht der Creator nur bei Mitgliedern und bei Followern, die E-Mails zugestimmt haben.
 */
const people = (creatorId: string) => Prisma.sql`
  select u.id as user_id, u.display_name as name, p.since as member_since,
    case when s.status is not null or f.email_opt_in_at is not null then u.email::text end as email,
    coalesce(s.status, 'follower') as status,
    case when s.status in ('active', 'past_due', 'paused') then s.tier_id else coalesce(m.tier_id, s.tier_id) end as tier_id,
    coalesce(n.months, 0)::int as months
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
    select status, tier_id from subscriptions
    where creator_id = ${creatorId}::uuid and user_id = u.id and status <> 'incomplete'
    order by array_position(array['active', 'past_due', 'paused', 'canceled'], status), created_at desc limit 1
  ) s on true
  left join lateral (
    select resource_id as tier_id from entitlements
    where creator_id = ${creatorId}::uuid and user_id = u.id and resource_type = 'tier' and source_type = 'manual'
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

const matching = ({ status, tier_id, min_months, query }: MemberFilter) => {
  const text = `%${query?.replace(/[\\%_]/g, '\\$&')}%`;
  return Prisma.join(
    [
      Prisma.sql`true`,
      ...(status ? [Prisma.sql`status = ${status}`] : []),
      ...(tier_id ? [Prisma.sql`tier_id = ${tier_id}::uuid`] : []),
      ...(min_months ? [Prisma.sql`months >= ${min_months}`] : []),
      ...(query ? [Prisma.sql`(name ilike ${text} or email ilike ${text})`] : []),
    ],
    ' and ',
  );
};

export async function countMembers(db: DbLike, creatorId: string, filter: MemberFilter) {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    select count(*)::int as count from (${people(creatorId)}) people where ${matching(filter)}`;
  return row!.count;
}

const readCursor = (cursor: string) => {
  const [since, id] = Buffer.from(cursor, 'base64url').toString().split(' ');
  if (!/^\d+\.\d+$/.test(since ?? '') || !/^[\da-f-]{36}$/.test(id ?? ''))
    throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return Prisma.sql`(member_since, user_id) < (to_timestamp(0) + ${since} * interval '1 second', ${id}::uuid)`;
};

/** Mitglieder und Follower, die neusten zuerst. */
export async function listMembers(
  db: DbLike,
  creatorId: string,
  filter: MemberFilter,
  { cursor, limit }: { cursor?: string; limit: number },
) {
  const rows = await db.$queryRaw<MemberRow[]>`
    select *, extract(epoch from member_since)::text as since from (${people(creatorId)}) people
    where ${matching(filter)} and ${cursor === undefined ? Prisma.sql`true` : readCursor(cursor)}
    order by member_since desc, user_id desc limit ${limit + 1}`;
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    items: await withTotals(db, creatorId, rows.slice(0, limit)),
    next_cursor: last ? Buffer.from(`${last.since} ${last.user_id}`).toString('base64url') : null,
  };
}

export async function findMember(db: DbLike, creatorId: string, userId: string) {
  const rows = await db.$queryRaw<MemberRow[]>`
    select *, '' as since from (${people(creatorId)}) people where user_id = ${userId}::uuid`;
  return (await withTotals(db, creatorId, rows))[0] ?? null;
}

/** Ergänzt, was jemand insgesamt bezahlt hat (nach Rückerstattungen, vor Gebühren), und die Zahl der Notizen. */
async function withTotals(db: DbLike, creator_id: string, rows: MemberRow[]) {
  const ids = rows.map((row) => row.user_id);
  const [spent, notes] = ids.length
    ? await Promise.all([
        db.$queryRaw<{ user_id: string; currency: string; amount: bigint }[]>`
          select user_id, currency::text as currency, sum(gross_minor - coalesce((
            select sum(r.amount_minor) from refunds r where r.payment_id = p.id and r.status = 'succeeded'
          ), 0))::bigint as amount
          from payments p
          where creator_id = ${creator_id}::uuid and user_id = any(${ids}::uuid[])
            and status in ('succeeded', 'partially_refunded')
          group by user_id, currency order by currency`,
        db.member_notes.groupBy({
          by: ['user_id'],
          where: { creator_id, user_id: { in: ids } },
          _count: true,
        }),
      ])
    : [[], []];
  return rows.map(({ since: _since, ...row }) => ({
    ...row,
    total_spent: spent
      .filter((sum) => sum.user_id === row.user_id)
      .map((sum) => ({ amount_minor: Number(sum.amount), currency: sum.currency })),
    note_count: notes.find((n) => n.user_id === row.user_id)?._count ?? 0,
  }));
}

/** Was ein Mitglied gerade öffnen darf, mit dem Namen der Sache. */
export async function memberAccess(db: DbLike, creator_id: string, user_id: string) {
  const rows = await db.entitlements.findMany({
    where: {
      creator_id,
      user_id,
      resource_type: { in: ['tier', 'post', 'product'] },
      revoked_at: null,
      OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
    },
    orderBy: { id: 'desc' },
  });
  const find = (type: string) => ({
    where: { id: { in: rows.filter((r) => r.resource_type === type).map((r) => r.resource_id) } },
  });
  const [tiers, posts, products] = await Promise.all([
    db.tiers.findMany({ ...find('tier'), select: { id: true, name: true } }),
    db.posts.findMany({ ...find('post'), select: { id: true, title: true } }),
    db.products.findMany({ ...find('product'), select: { id: true, name: true } }),
  ]);
  const titles = new Map([
    ...tiers.map((t) => [t.id, t.name] as const),
    ...posts.map((p) => [p.id, p.title] as const),
    ...products.map((p) => [p.id, p.name] as const),
  ]);
  return rows.map((row) => ({ ...entitlementView(row), title: titles.get(row.resource_id) ?? '' }));
}

/** Schema `Entitlement`. */
export const entitlementView = (row: Prisma.entitlementsGetPayload<object>) => ({
  id: row.id,
  resource_type: row.resource_type,
  resource_id: row.resource_id,
  source_type: row.source_type,
  starts_at: row.starts_at,
  ends_at: row.ends_at,
});
