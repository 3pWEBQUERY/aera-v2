import { PRICE_MIN } from '@aera/core/onboarding';
import type { DbLike } from './index';

/*
 * Guthaben eines Fans bei einem Creator (W-4). Die Tabelle ist ein Journal: Zeilen kommen nur dazu, der Stand ist ihre
 * Summe. Guthaben lässt sich nicht auszahlen, nur für Beiträge und Produkte dieses Creators einlösen.
 */

interface Holder {
  creator_id: string;
  user_id: string;
  currency: string;
}

export async function creditBalance(db: DbLike, { creator_id, user_id, currency }: Holder) {
  const { _sum } = await db.credits.aggregate({
    where: { creator_id, user_id, currency },
    _sum: { amount_minor: true },
  });
  return Math.max(0, Number(_sum.amount_minor ?? 0));
}

/**
 * Wie viel Guthaben ein Kauf verbraucht. Der Rest ist entweder null oder mindestens der kleinste Betrag, den Stripe
 * noch belastet.
 */
export function usableCredit(amount: number, balance: number) {
  const credit = Math.min(amount, balance);
  return credit === amount ? credit : Math.max(0, Math.min(credit, amount - PRICE_MIN));
}

/**
 * Richtet das Guthaben nach dem Stand einer Bestellung: Offen oder bezahlt ist es verbraucht, abgebrochen oder ganz
 * erstattet kommt es zurück. Darf beliebig oft laufen und gehört in die Transaktion, die den Stand ändert.
 */
export async function alignCredit(tx: DbLike, orderId: string) {
  const order = await tx.orders.findUniqueOrThrow({ where: { id: orderId } });
  if (!order.credit_minor) return;
  const { creator_id, user_id, currency } = order;
  const { _sum } = await tx.credits.aggregate({
    where: { order_id: orderId },
    _sum: { amount_minor: true },
  });
  const back = ['failed', 'expired', 'refunded'].includes(order.status);
  const change = (back ? 0n : -order.credit_minor) - (_sum.amount_minor ?? 0n);
  if (!change) return;
  await tx.credits.create({
    data: {
      creator_id,
      user_id,
      currency,
      order_id: orderId,
      amount_minor: change,
      reason: change < 0 ? 'purchase' : 'returned',
    },
  });
}
