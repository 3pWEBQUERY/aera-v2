import type { GiftMonths } from '@aera/core/gifts';

/** Was ein Knopf verkauft. Den Preis bestimmt die API, die Währung und bei Stufen der Preis sind nur der Startwert. */
export type BuyItem =
  | { kind: 'tier'; id: string; price_id: string; currency: string }
  | { kind: 'post' | 'product' | 'message_unlock'; id: string; currency: string }
  /** Ohne Monate ist es ein Beitrag, sonst eine Stufe. */
  | { kind: 'gift'; id: string; months?: GiftMonths; currency: string; currencies: string[] }
  | { kind: 'tip'; currency: string }
  | { kind: 'paid_message'; message: string; days: number; currency: string; currencies: string[] }
  | {
      kind: 'request';
      id: string;
      answers: Record<string, string>;
      days: number;
      currency: string;
      currencies: string[];
    };

/** Ein Kauf als Teil der Adresse, damit er den Wechsel von der eigenen Domain hierher übersteht (S-2). */
export const BUY_PARAM = 'kaufen';
const ID = '[0-9a-f-]{36}';
const BUY = new RegExp(
  `^(?:(tip)|(gift)[.](${ID})(?:[.](1|3|6|12))?|(tier)[.](${ID})[.](${ID})|(post|product)[.](${ID}))[.](CHF|EUR|USD)$`,
);
export const writeItem = (item: BuyItem) =>
  [
    item.kind,
    'id' in item && item.id,
    'price_id' in item && item.price_id,
    'months' in item && item.months,
    item.currency,
  ]
    .filter(Boolean)
    .join('.');
export function readItem(text: string): BuyItem | null {
  const [, tip, gift, giftId, months, tier, tierId, price_id, kind, id, currency = ''] = BUY.exec(text) ?? [];
  if (tip) return { kind: 'tip', currency };
  if (gift)
    return {
      kind: 'gift',
      id: giftId!,
      ...(months && { months: Number(months) as GiftMonths }),
      currency,
      currencies: [currency],
    };
  if (tier) return { kind: 'tier', id: tierId!, price_id: price_id!, currency };
  return kind ? { kind: kind as 'post' | 'product', id: id!, currency } : null;
}
