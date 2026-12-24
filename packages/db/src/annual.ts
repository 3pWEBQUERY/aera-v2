import { Prisma, type Db, type DbLike } from './index';

/*
 * Angebot zum Jahresabo (B-6): Wer zwei Monate bezahlt hat, sieht unter seinen Mitgliedschaften, was die jährliche
 * Zahlung spart, und bekommt dazu einmal eine E-Mail.
 */

export interface AnnualOffer {
  id: string;
  price_id: string;
  /** Preis für ein Jahr. */
  amount_minor: number;
  monthly_minor: number;
  /** Was ein Jahr weniger kostet als zwölf Monate. */
  saving_minor: number;
  currency: string;
}

/** Ein laufender Rabatt oder ein vorgemerkter Wechsel geht vor. */
const offered = Prisma.sql`
  select s.id, y.id as price_id, y.amount_minor::int as amount_minor, p.amount_minor::int as monthly_minor,
    (p.amount_minor * 12 - y.amount_minor)::int as saving_minor, s.currency::text as currency
  from subscriptions s
  join creators c on c.id = s.creator_id and c.status = 'published' and c.annual_offer
  join tiers t on t.id = s.tier_id and t.status = 'published'
  join prices p on p.id = s.price_id and p.billing_interval = 'month'
  join prices y on y.tier_id = s.tier_id and y.currency = s.currency and y.billing_interval = 'year'
    and y.valid_until is null and y.amount_minor < p.amount_minor * 12
  where s.status = 'active' and not s.cancel_at_period_end and s.pending_price_id is null
    and s.created_at < now() - interval '1 month'
    and exists (select from creator_features f
      where f.creator_id = s.creator_id and f.feature = 'memberships' and f.enabled)
    and not exists (select from offers o
      where o.redeemed_subscription_id = s.id and o.redeemed_at is not null and o.ended_at is null
        and o.redeemed_at + make_interval(months => o.duration_months) > now())
    and (select count(*) from payments m
      where m.subscription_id = s.id and m.status in ('succeeded', 'partially_refunded') and m.gross_minor > 0) >= 2`;

export async function annualOffers(db: DbLike, ids: string[]) {
  const rows = await db.$queryRaw<AnnualOffer[]>`${offered} and s.id = any(${ids}::uuid[])`;
  return new Map(rows.map((row) => [row.id, row]));
}

const BATCH = 100;

/** Reiht die E-Mail ein, wenige Tage bevor der bezahlte Monat endet. */
export async function queueAnnualOffers(db: Db, queue: (id: string) => Promise<unknown>) {
  const due = await db.$queryRaw<AnnualOffer[]>`
    ${offered} and s.annual_offered_at is null
      and s.current_period_end between now() + interval '1 day' and now() + interval '5 days'
    order by s.current_period_end limit ${BATCH}`;
  for (const { id } of due) {
    await queue(id);
    await db.subscriptions.update({ where: { id }, data: { annual_offered_at: new Date() } });
  }
}
