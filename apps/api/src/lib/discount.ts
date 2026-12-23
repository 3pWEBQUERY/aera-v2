import { hashToken } from '@aera/core/tokens';
import type { DbLike, offers } from '@aera/db';
import type { Billing } from './billing';
import type { CheckoutInput, Purchase } from './checkout';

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
