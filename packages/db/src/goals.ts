import type { DbLike, funding_goals } from './index';

/**
 * Stand eines Finanzierungsziels (E-11): was Fans in seiner Zeit gezahlt haben, abzüglich Erstattungen und
 * Rückbuchungen. Andere Währungen zählen zum Kurs des Tages, an dem die Zahlung kam, damit der Stand nicht mit dem Kurs
 * schwankt. Ohne Kurs zählt nur die Währung des Ziels.
 */
export async function goalProgress(
  db: DbLike,
  goal: Pick<funding_goals, 'creator_id' | 'currency' | 'counts' | 'starts_at' | 'ends_at' | 'closed_at'>,
) {
  const { creator_id, currency, counts, starts_at, ends_at, closed_at } = goal;
  const until = [ends_at, closed_at].filter((at) => at !== null).sort((a, b) => +a - +b)[0] ?? null;
  const [row] = await db.$queryRaw<{ raised_minor: bigint; supporters: bigint }[]>`
    with paid as (
      select p.user_id, p.currency, coalesce(p.paid_at, p.created_at)::date as day,
        p.gross_minor - (select coalesce(sum(r.amount_minor), 0) from refunds r
          where r.payment_id = p.id and r.status <> 'failed') as amount
      from payments p
      where p.creator_id = ${creator_id}::uuid and p.status in ('succeeded', 'partially_refunded')
        and coalesce(p.paid_at, p.created_at) >= ${starts_at}
        and (${until}::timestamptz is null or coalesce(p.paid_at, p.created_at) < ${until}::timestamptz)
        and (${counts} = 'all' or exists (
          select 1 from order_items i where i.order_id = p.order_id and i.kind = 'tip'))
    )
    select coalesce(round(sum(paid.amount * case when paid.currency = ${currency} then 1 else home.rate / own.rate end)), 0)::bigint
        as raised_minor,
      count(distinct paid.user_id) filter (where paid.currency = ${currency} or home.rate / own.rate is not null) as supporters
    from paid
      left join lateral (
        select case when paid.currency = 'EUR' then 1 else (select rate from fx_rates
          where base = 'EUR' and quote = paid.currency
          order by as_of > paid.day, abs(as_of - paid.day) limit 1) end as rate
      ) own on true
      left join lateral (
        select case when ${currency} = 'EUR' then 1 else (select rate from fx_rates
          where base = 'EUR' and quote = ${currency}
          order by as_of > paid.day, abs(as_of - paid.day) limit 1) end as rate
      ) home on true
    where paid.amount > 0`;
  return { raised_minor: Number(row!.raised_minor), supporters: Number(row!.supporters) };
}

/** Das offene Ziel eines Creators. Ist seine Zeit um, bleibt es stehen, bis er es schliesst. */
export const openGoal = (db: DbLike, creator_id: string) =>
  db.funding_goals.findFirst({ where: { creator_id, closed_at: null } });
