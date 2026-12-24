import { PERIOD_DAYS, type OverlayPeriod } from '@aera/core/stream';
import type { Db, DbLike } from './index';

/** Was privat zwischen Fan und Creator läuft, erscheint nie im Stream. */
const PRIVATE = ['paid_message', 'message_unlock'];
interface Supporter {
  name: string;
  amount_minor: bigint;
  currency: string;
}

/** Die letzten Trinkgelder, neuen Mitglieder und Käufe (SW-2). Verlängerungen zählen hier nicht. */
export const recentSupporters = (db: DbLike, creatorId: string, count: number) =>
  db.$queryRaw<Supporter[]>`
    select coalesce(u.display_name, '') as name, p.gross_minor as amount_minor, p.currency
    from payments p join users u on u.id = p.user_id
    where p.creator_id = ${creatorId}::uuid and p.status = 'succeeded'
      and not exists (select 1 from order_items i where i.order_id = p.order_id and i.kind = any (${PRIVATE}))
      and (p.subscription_id is null or not exists (select 1 from payments earlier
        where earlier.subscription_id = p.subscription_id and earlier.status = 'succeeded' and earlier.id < p.id))
      and p.gross_minor > (select coalesce(sum(r.amount_minor), 0) from refunds r
        where r.payment_id = p.id and r.status <> 'failed')
    order by p.paid_at desc nulls last, p.id desc
    limit ${count}`;

/**
 * Wer am meisten gegeben hat, abzüglich Erstattungen und umgerechnet in die Währung des Creators. Ohne Tageskurs zählt
 * nur diese eine Währung. Fans ohne Namen fehlen, denn eine Liste aus «Jemand» sagt nichts.
 */
export const topSupporters = (
  db: DbLike,
  creatorId: string,
  { count, currency, period }: { count: number; currency: string; period: OverlayPeriod },
) => {
  const days = PERIOD_DAYS[period];
  const since = days ? new Date(Date.now() - days * 24 * 3600_000) : new Date(0);
  return db.$queryRaw<Supporter[]>`
    with rates as (
      select distinct on (quote) quote, rate from fx_rates where base = 'EUR' order by quote, as_of desc
    ), known as (
      select quote, rate from rates union all select 'EUR', 1 where not exists (select 1 from rates where quote = 'EUR')
    )
    select u.display_name as name, ${currency} as currency,
      round(sum(
        (p.gross_minor - (select coalesce(sum(r.amount_minor), 0) from refunds r
          where r.payment_id = p.id and r.status <> 'failed'))
        * case when p.currency = ${currency} then 1 else home.rate / own.rate end
      ))::bigint as amount_minor
    from payments p join users u on u.id = p.user_id
      left join known own on own.quote = p.currency
      left join known home on home.quote = ${currency}
    where p.creator_id = ${creatorId}::uuid and p.status = 'succeeded' and coalesce(p.paid_at, p.created_at) >= ${since}
      and trim(coalesce(u.display_name, '')) <> ''
      and not exists (select 1 from order_items i where i.order_id = p.order_id and i.kind = any (${PRIVATE}))
    group by u.id, u.display_name
    having sum((p.gross_minor - (select coalesce(sum(r.amount_minor), 0) from refunds r
      where r.payment_id = p.id and r.status <> 'failed'))
      * case when p.currency = ${currency} then 1 else home.rate / own.rate end) > 0
    order by amount_minor desc, u.id
    limit ${count}`;
};

/**
 * Entscheidet über eine wartende Nachricht (SW-3) und ergibt den Alert, der jetzt laufen darf. Abgelehnt läuft er ohne
 * die Nachricht, denn das Trinkgeld ist bezahlt. Null heisst: Es ist schon entschieden.
 */
export const decideMessage = (
  db: Db,
  {
    id,
    creator_id,
    approve,
    by,
  }: { id: string; creator_id: string; approve: boolean; by: 'creator' | 'moderator' },
) =>
  db.$transaction(async (tx) => {
    const now = new Date();
    const { count } = await tx.stream_messages.updateMany({
      where: { id, creator_id, status: 'pending' },
      data: { status: approve ? 'approved' : 'rejected', decided_by: by, decided_at: now },
    });
    if (!count) return null;
    const { alert_event_id } = await tx.stream_messages.findUniqueOrThrow({ where: { id } });
    await tx.alert_events.update({
      where: { id: alert_event_id },
      data: { released_at: now, ...(!approve && { message: null }) },
    });
    return alert_event_id;
  });
