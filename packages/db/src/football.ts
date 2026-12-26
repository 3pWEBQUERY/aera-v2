import {
  evaluate,
  scopeRules,
  type Entry,
  type Edition,
  type Result,
  type Rules,
  type Rule,
  type Snapshot,
} from '@aera/core/fm';
import type { DbLike, fm_rounds, fm_books, fm_snapshots } from './index';
import { requestRefund, RefundError } from './refunds';
const day = 86400000;
export class Capacity extends Error {}
export const endDate = (r: Rules, now: Date) =>
  new Date(Math.max(r.start ? Date.parse(r.start) : 0, now.getTime()) + day * r.days);
export async function reserveSeat(
  db: DbLike,
  round: fm_rounds,
  user_id: string,
  player: string,
  grant = false,
  needsMembership = false,
) {
  const round_id = round.id,
    r = round.rules as Rules,
    now = new Date();
  await db.$queryRaw`select id from fm_rounds where id=${round_id}::uuid for update`;
  await db.fm_seats.updateMany({
    where: { round_id, slot: { not: null }, until_at: { lte: now } },
    data: { slot: null, status: 'ended' },
  });
  const current = await db.fm_seats.findMany({ where: { round_id, slot: { not: null } } });
  const previous = await db.fm_seats.findFirst({
    where: { round_id, user_id, player, status: { in: ['wait', 'application', 'active', 'reserved'] } },
  });
  if (
    !r.players.includes(player) ||
    current.filter((s) => s.user_id === user_id).length >= r.limit ||
    previous?.slot != null ||
    previous?.order_id ||
    previous?.subscription_id ||
    (needsMembership && !(r.tier && r.guaranteed)) ||
    (!grant && previous) ||
    (grant && !previous)
  )
    throw new Capacity();
  const occupied = new Set(current.filter((s) => s.player === player).map((s) => s.slot));
  const slot = Array.from({ length: r.slots }, (_, i) => i + 1).find((n) => !occupied.has(n));
  const status =
    !grant && r.allocation === 'application'
      ? 'application'
      : !slot
        ? 'wait'
        : r.product || needsMembership
          ? 'reserved'
          : 'active';
  const data = {
    round_id,
    user_id,
    player,
    status,
    slot: status === 'active' || status === 'reserved' ? slot : null,
    until_at: status === 'reserved' ? new Date(now.getTime() + 15 * 60000) : endDate(r, now),
    created_at: now,
    activated_at: status === 'active' ? now : null,
  };
  if (grant && !slot) throw new Capacity();
  const seat = previous
    ? await db.fm_seats.update({ where: { id: previous.id }, data })
    : await db.fm_seats.create({ data });
  if (grant) await notifySeat(db, round.book_id, seat.user_id, seat.id);
  return seat;
}
async function notifySeat(db: DbLike, book_id: string, user_id: string, seat: string) {
  if (await db.fm_readers.count({ where: { book_id, user_id, blocked: false, topics: { has: 'sponsor' } } }))
    await db.fm_notices.createMany({
      data: [{ book_id, user_id, event_key: 'sponsor-' + seat, kind: 'sponsor' }],
      skipDuplicates: true,
    });
}
// A product dedicated to limited places cannot be bought without an actual hold.
export async function bindSeat(
  db: DbLike,
  creator_id: string,
  user_id: string,
  product: string,
  order_id: string,
  choice?: string,
) {
  const found = await db.fm_rounds.findMany({
    where: { kind: 'sponsor', fm_books: { creator_id }, rules: { path: ['product'], equals: product } },
    select: { id: true },
  });
  if (!found.length) return;
  if (!choice || !(await db.feature_flags.findUnique({ where: { key: 'football' } }))?.enabled)
    throw new Capacity();
  const changed = await db.fm_seats.updateMany({
    where: {
      id: choice,
      user_id,
      round_id: { in: found.map((x) => x.id) },
      status: 'reserved',
      order_id: null,
      subscription_id: null,
      slot: { not: null },
      until_at: { gt: new Date() },
      fm_rounds: {
        fm_books: { archived: false, fm_studios: { enabled: true } },
        fm_snapshots_fm_rounds_book_id_snapshot_idTofm_snapshots: {
          release_at: { lte: new Date() },
          withdrawn_at: null,
        },
      },
    },
    data: { order_id },
  });
  if (!changed.count) throw new Capacity();
}
export async function settleSeat(db: DbLike, order_id: string, paid: Date) {
  const seat = await db.fm_seats.findUnique({ where: { order_id }, include: { fm_rounds: true } });
  if (!seat || seat.activated_at || seat.status === 'active') return;
  const r = seat.fm_rounds.rules as Rules;
  const changed = await db.fm_seats.updateMany({
    where: { id: seat.id, status: 'reserved', slot: { not: null }, until_at: { gt: new Date() } },
    data: { status: 'active', activated_at: paid, until_at: endDate(r, paid) },
  });
  if (changed.count) return notifySeat(db, seat.fm_rounds.book_id, seat.user_id, seat.id);
  await db.fm_seats.update({ where: { id: seat.id }, data: { status: 'refund', slot: null } });
  await db.entitlements.updateMany({
    where: { source_type: 'order', source_id: order_id, revoked_at: null },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  await db.fm_notices.createMany({
    data: [{ book_id: seat.fm_rounds.book_id, user_id: seat.user_id, event_key: order_id, kind: 'refund' }],
    skipDuplicates: true,
  });
  const payment = await db.payments.findFirst({ where: { order_id, status: 'succeeded' } });
  if (payment)
    try {
      await requestRefund(db, { paymentId: payment.id, reason: 'requested' });
    } catch (e) {
      if (!(e instanceof RefundError)) throw e;
    }
}

// Only an explicit hold sold via the magazine includes this one-off benefit.
// An ordinary subscription bought elsewhere carries no promise of a place.
export async function bindMemberSeat(
  db: DbLike,
  creator_id: string,
  user_id: string,
  tier: string,
  subscription_id: string,
  seat: string,
  slug: string,
) {
  if (!(await db.feature_flags.findUnique({ where: { key: 'football' } }))?.enabled) throw new Capacity();
  const bound = await db.fm_seats.updateMany({
    where: {
      id: seat,
      user_id,
      slot: { not: null },
      status: 'reserved',
      order_id: null,
      subscription_id: null,
      until_at: { gt: new Date() },
      fm_rounds: {
        kind: 'sponsor',
        fm_books: { creator_id, slug, archived: false, fm_studios: { enabled: true } },
        fm_snapshots_fm_rounds_book_id_snapshot_idTofm_snapshots: {
          release_at: { lte: new Date() },
          withdrawn_at: null,
        },
        AND: [{ rules: { path: ['tier'], equals: tier } }, { rules: { path: ['guaranteed'], equals: true } }],
      },
    },
    data: { subscription_id },
  });
  if (!bound.count) throw new Capacity();
}

// Called under the subscription lock. A repeated activation, plan change or
// renewal cannot issue the benefit twice, even after its fixed term expired.
export async function settleMemberSeat(db: DbLike, subscription_id: string) {
  const seat = await db.fm_seats.findUnique({ where: { subscription_id }, include: { fm_rounds: true } });
  if (!seat || seat.activated_at) return;
  const now = new Date();
  const activated = await db.fm_seats.updateMany({
    where: { id: seat.id, status: 'reserved', slot: { not: null }, until_at: { gt: now } },
    data: { status: 'active', activated_at: now, until_at: endDate(seat.fm_rounds.rules as Rules, now) },
  });
  if (activated.count) return notifySeat(db, seat.fm_rounds.book_id, seat.user_id, seat.id);
  await db.fm_seats.update({ where: { id: seat.id }, data: { status: 'refund', slot: null } });
  await db.entitlements.updateMany({
    where: { source_type: 'subscription', source_id: subscription_id, revoked_at: null },
    data: { revoked_at: now, revoke_reason: 'refund' },
  });
  await db.fm_notices.createMany({
    data: [
      { user_id: seat.user_id, book_id: seat.fm_rounds.book_id, event_key: subscription_id, kind: 'refund' },
    ],
    skipDuplicates: true,
  });
}
// Also covers a payment row committed after the confirmation.
export async function pendingFootball(db: DbLike) {
  // Payments and activation notifications may arrive in either order.
  const unserved = await db.$queryRaw<{ id: string }[]>`select p.id from fm_seats s
    join lateral (select id,status from payments where subscription_id=s.subscription_id order by paid_at,id limit 1) p on true
    where s.status='refund' and s.subscription_id is not null and p.status='succeeded'
      and not exists (select 1 from refunds r where r.payment_id=p.id) limit 40`;
  for (const p of unserved) {
    try {
      await requestRefund(db, { paymentId: p.id, reason: 'requested' });
    } catch (e) {
      if (!(e instanceof RefundError)) throw e;
    }
  }
  await db.$executeRaw`update fm_seats s set slot=null,status='ended'
    where status='active' and subscription_id is not null and
      (select p.status from payments p where p.subscription_id=s.subscription_id order by paid_at,id limit 1) in ('disputed','refunded')`;
  const seats = await db.fm_seats.findMany({
    where: {
      status: 'refund',
      orders: { payments: { some: { status: 'succeeded', refunds: { none: {} } } } },
    },
    include: { orders: { include: { payments: true } } },
    take: 40,
  });
  for (const seat of seats) {
    const payment = seat.orders?.payments.find((p) => p.status === 'succeeded');
    if (payment)
      try {
        await requestRefund(db, { paymentId: payment.id, reason: 'requested' });
      } catch (e) {
        if (!(e instanceof RefundError)) throw e;
      }
  }
  await db.$executeRaw`update fm_seats s set slot=null,status='ended' where slot is not null and
 (until_at<=now() or (s.status='active' and s.order_id is not null and not exists(select 1 from entitlements e where e.source_type='order' and e.source_id=s.order_id and e.revoked_at is null)))`;
  if (!(await db.feature_flags.findUnique({ where: { key: 'football' } }))?.enabled) return;
  await dueCorrections(db);
  await db.$executeRaw`insert into fm_notices (user_id,book_id,event_key,kind)
 select r.user_id,r.book_id,'edition-'||s.lineage,'edition' from fm_readers r join fm_books b on b.id=r.book_id
 join fm_studios fs on fs.creator_id=b.creator_id and fs.enabled join creators c on c.id=fs.creator_id and c.status='published'
 join fm_snapshots s on s.book_id=b.id and s.release_at<=now() and s.withdrawn_at is null and s.release_at>r.arrived_at
 join users u on u.id=r.user_id and u.status='active'
 where not r.blocked and 'edition'=any(r.topics) on conflict do nothing`;
  await db.$executeRaw`insert into fm_notices (user_id,book_id,event_key,kind)
 select distinct r.user_id,r.book_id,'digest-'||date_trunc('week',now())::date,'digest'
 from fm_readers r join fm_books b on b.id=r.book_id join fm_studios fs on fs.creator_id=b.creator_id and fs.enabled
 join creators c on c.id=b.creator_id and c.status='published' join users u on u.id=r.user_id and u.status='active'
 join fm_snapshots s on s.book_id=b.id and s.withdrawn_at is null and s.release_at between greatest(r.arrived_at,date_trunc('week',now())-interval '7 days') and date_trunc('week',now())
 where not r.blocked and 'digest'=any(r.topics) on conflict do nothing`;
}

export class CorrectionError extends Error {}
export async function correctFootball(
  db: DbLike,
  b: fm_books,
  old: fm_snapshots,
  next: fm_snapshots,
  review = false,
) {
  const changes: { title: string; before: Result | null; after: Result | null }[] = [];
  const rounds = await db.fm_rounds.findMany({
    where: { book_id: b.id, OR: [{ snapshot_id: old.id }, { resolved_id: old.id }] },
  });
  for (const r of rounds) {
    const snapshot_id = r.snapshot_id === old.id ? next.id : r.snapshot_id;
    const resolved_id = r.resolved_id === old.id ? next.id : r.resolved_id;
    let result = r.result as Result | null;
    if (result && resolved_id && ['manager', 'scouts'].includes(r.kind)) {
      const [a, z, answers] = await Promise.all([
        db.fm_snapshots.findUniqueOrThrow({ where: { id: snapshot_id } }),
        db.fm_snapshots.findUniqueOrThrow({ where: { id: resolved_id } }),
        db.fm_entries.findMany({ where: { round_id: r.id, kind: 'answer' } }),
      ]);
      try {
        result = {
          ...result,
          ...evaluate(
            r.rules as Rules,
            a.content as Snapshot,
            z.content as Snapshot,
            answers.map((e) => e.body as Entry),
          ),
          corrected: true,
        };
      } catch (e) {
        throw new CorrectionError((e as Error).message);
      }
    }
    changes.push({ title: (r.rules as Rules).title, before: r.result as Result | null, after: result });
    if (review) continue;
    if (result && resolved_id && r.published_at)
      await db.fm_results.create({
        data: { round_id: r.id, start_id: snapshot_id, end_id: resolved_id, result },
      });
    await db.fm_rounds.update({
      where: { id: r.id },
      data: { snapshot_id, resolved_id, result: result ?? undefined },
    });
  }
  if (review) return changes;
  await db.fm_decisions.updateMany({
    where: { book_id: b.id, snapshot_id: old.id },
    data: { snapshot_id: next.id },
  });
  await db.fm_entries.updateMany({
    where: { snapshot_id: old.id },
    data: { snapshot_id: next.id, share_hash: null },
  });
  await db.fm_snapshots.update({ where: { id: old.id }, data: { withdrawn_at: new Date() } });
  return changes;
}

// Executed within the same database transaction as the notices. Never publish a
// stale replacement, or open an active competition behind a changed paywall.
async function dueCorrections(db: DbLike) {
  const due = await db.$queryRaw<
    { id: string }[]
  >`select s.id from fm_snapshots s join fm_books b on b.id=s.book_id
 join fm_studios st on st.creator_id=b.creator_id and st.enabled
 where s.scheduled_at<=now() and s.withdrawn_at is null and s.release_at is null
 order by s.scheduled_at limit 10 for update of s,b skip locked`;
  for (const { id } of due) {
    const next = await db.fm_snapshots.findUniqueOrThrow({ where: { id } });
    const b = await db.fm_books.findUniqueOrThrow({ where: { id: next.book_id } });
    const old =
      next.replaces_id &&
      (await db.fm_snapshots.findFirst({
        where: {
          book_id: b.id,
          id: next.replaces_id,
          lineage: next.lineage,
          withdrawn_at: null,
          release_at: { lte: new Date() },
        },
      }));
    try {
      if (!old || b.archived || old.revision >= next.revision) throw new CorrectionError('stale');
      const rules = (await db.fm_rules.findMany({ where: { book_id: b.id } })) as Rule[];
      const select = scopeRules(rules, next);
      const free = (area: 'squad' | 'profiles' | 'community') => {
        const restrictions = select(area);
        return (
          (next.editorial as Edition).sections.includes(area) &&
          (!restrictions.length || restrictions.some((r) => r.audience === 'public'))
        );
      };
      const current = await db.fm_rounds.findMany({
        where: {
          snapshot_id: old.id,
          kind: { in: ['scouts', 'manager', 'quiz'] },
          closes_at: { gt: new Date() },
        },
      });
      if (
        current.some((r) => !free('community') || (r.kind !== 'quiz' && !free('profiles') && !free('squad')))
      )
        throw new CorrectionError('free');
      await correctFootball(db, b, old, next, true);
    } catch (error) {
      if (!(error instanceof CorrectionError)) throw error;
      await db.fm_snapshots.update({
        where: { id },
        data: { scheduled_at: null, replaces_id: null, schedule_error: error.message },
      });
      continue;
    }
    if (!old) continue;
    await correctFootball(db, b, old, next);
    await db.fm_snapshots.update({
      where: { id },
      data: { scheduled_at: null, replaces_id: null, release_at: next.scheduled_at, schedule_error: null },
    });
  }
}
