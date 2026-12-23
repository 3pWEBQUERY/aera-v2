import { hashToken } from '@aera/core/tokens';
import type { DbLike, offers, subscriptions } from '@aera/db';
import type { Billing } from './billing';
import type { CheckoutInput, Purchase } from './checkout';
import { addMonths } from './months';

/** Rabatt auf die ersten Monate einer Mitgliedschaft. */
export interface Discount {
  offer: offers;
  /** Was die erste Zahlung günstiger wird. */
  amount: number;
}

/**
 * Wechselrabatt aus einer Einladung (W-1). Er gilt für Monatspreise und, wenn die Einladung eine Stufe nennt, nur für
 * diese. Passt etwas nicht, gilt der normale Preis; die Kasse zeigt vor der Zahlung immer den Betrag.
 */
export async function findDiscount(
  db: DbLike,
  { invite_token }: Pick<CheckoutInput, 'invite_token'>,
  { creator, what }: Purchase,
): Promise<Discount | null> {
  if (!invite_token || what.kind !== 'tier' || what.price.billing_interval !== 'month') return null;
  const member = await db.import_members.findUnique({
    where: { invite_token_hash: hashToken(invite_token) },
    include: { offers: true },
  });
  const offer = member?.offers;
  if (!offer || offer.creator_id !== creator.id || offer.redeemed_at) return null;
  if (offer.expires_at && offer.expires_at < new Date()) return null;
  if (offer.tier_id && offer.tier_id !== what.tierId) return null;
  return { offer, amount: discountOn(offer, Number(what.price.amount_minor)) };
}

export const discountOn = (offer: { percent_off: number }, amount: number) =>
  Math.round((amount * offer.percent_off) / 10_000);

/**
 * Reserviert den Rabatt für diese Mitgliedschaft. Ergibt false, solange ihn jemand anderes in einer offenen Zahlung
 * hat. Eingelöst ist er erst, wenn die Mitgliedschaft beginnt (`syncSubscription`).
 */
export async function reserveDiscount(tx: DbLike, { offer }: Discount, subscriptionId: string) {
  await tx.$queryRaw`select id from offers where id = ${offer.id}::uuid for update`;
  const now = await tx.offers.findUniqueOrThrow({
    where: { id: offer.id },
    include: { subscriptions: true },
  });
  if (now.redeemed_at || (now.subscriptions && !now.subscriptions.ended_at)) return false;
  await tx.offers.update({ where: { id: offer.id }, data: { redeemed_subscription_id: subscriptionId } });
  return true;
}

/**
 * Der Gutschein entsteht bei Stripe mit dem ersten Versuch. Dass er nur einmal gilt, sichert `reserveDiscount`: Eine
 * Grenze bei Stripe könnte schon ein Versuch mit abgelehnter Karte verbrauchen.
 */
export async function stripeCoupon(db: DbLike, billing: Billing, offer: offers) {
  if (offer.stripe_coupon_id) return offer.stripe_coupon_id;
  const id = await billing.createCoupon({
    offerId: offer.id,
    percent: offer.percent_off / 100,
    months: offer.duration_months,
  });
  await db.offers.update({ where: { id: offer.id }, data: { stripe_coupon_id: id } });
  return id;
}

/** Laufende Rabatte je Mitgliedschaft. Stripe zählt die Monate ab dem Tag, an dem der Rabatt begann. */
export async function runningDiscounts(db: DbLike, rows: Pick<subscriptions, 'id'>[]) {
  const offers = await db.offers.findMany({
    where: {
      redeemed_subscription_id: { in: rows.map((row) => row.id) },
      redeemed_at: { not: null },
      ended_at: null,
    },
  });
  return new Map(
    offers
      .map((offer) => ({ offer, ends_at: addMonths(offer.redeemed_at!, offer.duration_months) }))
      .filter(({ ends_at }) => ends_at > new Date())
      .map(({ offer, ends_at }) => [
        offer.redeemed_subscription_id!,
        { percent_off: offer.percent_off / 100, ends_at },
      ]),
  );
}

export const endDiscount = (tx: DbLike, subscriptionId: string) =>
  tx.offers.updateMany({
    where: { redeemed_subscription_id: subscriptionId, ended_at: null },
    data: { ended_at: new Date() },
  });

/**
 * Darf diese Mitgliedschaft den Rabatt beim Kündigen bekommen (B-2)? Nur auf Monatspreise, nicht zu einem laufenden
 * Rabatt dazu und höchstens einmal in zwölf Monaten, sonst lohnte sich regelmässiges Kündigen.
 */
export async function mayRetain(
  db: DbLike,
  row: Pick<subscriptions, 'id' | 'creator_id' | 'user_id' | 'pending_price_id' | 'current_period_end'>,
  price: { billing_interval: string },
) {
  const now = new Date();
  if (price.billing_interval !== 'month' || row.pending_price_id) return false;
  // Nach einer Pause kann die nächste Abbuchung so weit weg sein, dass der Rabatt vorher abliefe.
  if (!row.current_period_end || row.current_period_end > addMonths(now, 1)) return false;
  if ((await runningDiscounts(db, [row])).size) return false;
  const recent = await db.offers.count({
    where: {
      kind: 'retention',
      creator_id: row.creator_id,
      user_id: row.user_id,
      redeemed_at: { gt: addMonths(now, -12) },
    },
  });
  return !recent;
}
