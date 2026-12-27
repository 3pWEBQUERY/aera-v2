import { sendAutomatic } from './automations';
import type { MessageNotice } from './inbox';
import { Prisma, type Db, type DbLike } from './index';

/*
 * Treue-Belohnungen (B-5): Wer so viele Monate ohne Unterbruch Mitglied ist, wie eine Regel verlangt, bekommt ihre
 * Belohnung einmal. Das gilt auch für alle, die beim Anlegen der Regel schon so lange dabei sind.
 */

/** Zeit in Pausen zählt nicht mit. */
const paused = Prisma.sql`coalesce((
  select sum(coalesce((
    select min(e.occurred_at) from subscription_events e
    where e.subscription_id = s.id and e.type in ('resumed', 'canceled') and e.occurred_at > p.occurred_at
  ), now()) - p.occurred_at)
  from subscription_events p where p.subscription_id = s.id and p.type = 'paused'), interval '0')`;
const longEnough = (months: Prisma.Sql) =>
  Prisma.sql`s.status = 'active' and s.created_at + make_interval(months => ${months}) + ${paused} <= now()`;

// Dieselbe Zeitbasis wie bei der Prämienvergabe. Pausierte Tage verlängern die Laufzeit nicht.
export async function loyaltyStreaks(db: DbLike, userId: string) {
  return db.$queryRaw<{ id: string; creator: string; months: number; paused: boolean }[]>`
 select s.id,c.name as creator,
 greatest(0, (extract(year from tenure)*12+extract(month from tenure))::int) as months,
 s.status='paused' as paused
 from subscriptions s join creators c on c.id=s.creator_id
 cross join lateral (select age(now()-${paused},s.created_at) as tenure) active
 where s.user_id=${userId}::uuid and s.status in ('active','paused','past_due') and c.status='published'
 order by months desc, c.name,s.id`;
}

/** So viele Mitglieder sind jetzt schon so lange dabei. */
export async function countLoyal(db: DbLike, creatorId: string, months: number) {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    select count(*)::int as count from subscriptions s
    where s.creator_id = ${creatorId}::uuid and ${longEnough(Prisma.sql`${months}::int`)}`;
  return row!.count;
}

/** Abzeichen je Person bei diesem Creator, das jüngste zuerst. Es zeigt sich, solange die Mitgliedschaft läuft. */
export async function loyaltyBadges(db: DbLike, creatorIds: string[], userIds: string[]) {
  const rows = await db.$queryRaw<{ creator_id: string; user_id: string; badge: string }[]>`
    select g.creator_id, g.user_id, r.badge from loyalty_grants g
    join loyalty_rules r on r.id = g.rule_id and r.reward = 'badge' and r.archived_at is null
    where g.creator_id = any(${creatorIds}::uuid[]) and g.user_id = any(${userIds}::uuid[])
      and exists (select from subscriptions s where s.creator_id = g.creator_id and s.user_id = g.user_id
        and s.status in ('active', 'past_due', 'paused'))
    order by r.months desc, r.id`;
  return (creatorId: string, userId: string) =>
    rows.filter((row) => row.creator_id === creatorId && row.user_id === userId).map((row) => row.badge);
}

interface Due {
  rule_id: string;
  subscription_id: string;
}
/**
 * Ein Rabatt wartet, solange er nichts brächte: bei jährlicher Zahlung, neben einem laufenden Rabatt, vor einem Wechsel,
 * nach einer Kündigung oder wenn die nächste Abbuchung nach einer Pause weit weg ist.
 */
const due = (only: Prisma.Sql) => Prisma.sql`
  select r.id as rule_id, s.id as subscription_id
  from loyalty_rules r
  join creators c on c.id = r.creator_id and c.status = 'published'
  join subscriptions s on s.creator_id = r.creator_id and ${longEnough(Prisma.sql`r.months::int`)}
  join users u on u.id = s.user_id and u.status = 'active'
  where r.archived_at is null and ${only}
    and not exists (select from deletion_requests d where d.user_id = c.owner_user_id and d.status = 'scheduled')
    and not exists (select from loyalty_grants g where g.rule_id = r.id and g.user_id = s.user_id)
    and case r.reward
      when 'post' then exists (select from posts p where p.id = r.post_id and p.status = 'published' and p.deleted_at is null)
      when 'product' then exists (select from products p
        where p.id = r.product_id and p.status = 'published' and p.deleted_at is null)
      when 'discount' then s.stripe_subscription_id is not null and s.pending_price_id is null
        and not s.cancel_at_period_end
        and s.current_period_end between now() and now() + interval '1 month'
        and exists (select from prices p where p.id = s.price_id and p.billing_interval = 'month')
        and not exists (select from offers o
          where o.redeemed_subscription_id = s.id and o.redeemed_at is not null and o.ended_at is null
            and o.redeemed_at + make_interval(months => o.duration_months) > now())
      else true end`;

export interface LoyaltyPayments {
  createCoupon(input: { offerId: string; percent: number; months: number }): Promise<string>;
  applyCoupon(subscription: string, coupon: string): Promise<void>;
}

const BATCH = 200;
/** Zeit für die Anfragen an Stripe, während die Mitgliedschaft gesperrt ist. */
const CALL = { timeout: 40_000 };

/** Vergibt, was fällig ist. Jede Belohnung läuft für sich, ein Fehler hält die anderen nicht auf. */
export async function grantLoyalty(
  db: Db,
  payments: LoyaltyPayments,
  report: (err: unknown, id: string) => void,
) {
  const rows = await db.$queryRaw<
    Due[]
  >`${due(Prisma.sql`true`)} order by r.months, s.created_at limit ${BATCH}`;
  const notices: MessageNotice[] = [];
  for (const row of rows) {
    try {
      const notice = await db.$transaction((tx) => grant(tx, payments, row), CALL);
      if (notice) notices.push(notice);
    } catch (err) {
      report(err, `${row.rule_id}/${row.subscription_id}`);
    }
  }
  return notices;
}

async function grant(tx: DbLike, payments: LoyaltyPayments, { rule_id, subscription_id }: Due) {
  // Dieselbe Sperre wie beim Wechseln und Kündigen. Danach zählt nur, was dann noch gilt.
  await tx.$queryRaw`select id from subscriptions where id = ${subscription_id}::uuid for update`;
  const still = await tx.$queryRaw<Due[]>`
    ${due(Prisma.sql`r.id = ${rule_id}::uuid and s.id = ${subscription_id}::uuid`)}`;
  if (!still.length) return null;
  const rule = await tx.loyalty_rules.findUniqueOrThrow({ where: { id: rule_id } });
  const membership = await tx.subscriptions.findUniqueOrThrow({ where: { id: subscription_id } });
  const { creator_id, user_id } = membership;
  const { id: source_id } = await tx.loyalty_grants.create({ data: { rule_id, user_id, creator_id } });
  const resource_id = rule.post_id ?? rule.product_id;
  if (resource_id) {
    await tx.entitlements.create({
      data: {
        creator_id,
        user_id,
        resource_type: rule.reward,
        resource_id,
        source_type: 'loyalty',
        source_id,
      },
    });
  }
  const notice = rule.message ? await sendAutomatic(tx, { creator_id, user_id, text: rule.message }) : null;
  // Zuletzt, damit nichts mehr scheitert, wenn Stripe den Rabatt schon kennt.
  if (rule.reward === 'discount') {
    const offer = await tx.offers.create({
      data: {
        creator_id,
        user_id,
        kind: 'loyalty',
        percent_off: rule.percent_off!,
        duration_months: rule.duration_months!,
        redeemed_subscription_id: subscription_id,
        redeemed_at: new Date(),
      },
    });
    const stripe_coupon_id = await payments.createCoupon({
      offerId: offer.id,
      percent: offer.percent_off / 100,
      months: offer.duration_months,
    });
    await tx.offers.update({ where: { id: offer.id }, data: { stripe_coupon_id } });
    await payments.applyCoupon(membership.stripe_subscription_id!, stripe_coupon_id);
  }
  return notice;
}
