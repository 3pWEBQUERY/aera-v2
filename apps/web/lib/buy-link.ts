import type { GiftMonths } from '@aera/core/gifts';
import type { TextBlock } from '@aera/core/rich-text';

/** Was ein Knopf verkauft. Den Preis bestimmt die API, die Währung und bei Stufen der Preis sind nur der Startwert. */
export type BuyItem =
  | { kind: 'cart'; cart: import('@aera/core/shop').CartInput; currency: string; currencies: string[] }
  | { kind: 'tier'; id: string; price_id: string; currency: string; seat?: string; offer_test_id?: string }
  | {
      kind: 'post' | 'product' | 'bundle' | 'pass' | 'course' | 'message_unlock';
      seat?: string;
      offer_test_id?: string;
      id: string;
      currency: string;
    }
  /** Ohne Monate ist es ein Beitrag, sonst eine Stufe. */
  | { kind: 'gift'; id: string; months?: GiftMonths; currency: string; currencies: string[] }
  | { kind: 'wish'; id: string; currency: string; amount_minor: number }
  | { kind: 'tip'; currency: string; amount_minor?: number }
  | { kind: 'paid_message'; seal: string; days: number; currency: string; currencies: string[] }
  | {
      kind: 'request';
      partnership?: import('@aera/core/market').SponsorBooking;
      id: string;
      answers: Record<string, string>;
      days: number;
      currency: string;
      currencies: string[];
    }
  | {
      kind: 'booking';
      id: string;
      start: string;
      topic: string | null;
      /** Gewählte Zeit, wie die Kasse sie zeigt. */
      when: string;
      cancel_hours: number;
      currency: string;
      currencies: string[];
    }
  /** Zeit und Frist zeigt die Kasse nur an. */
  | {
      kind: 'group_session';
      id: string;
      when: string;
      cancel_hours: number;
      currency: string;
      currencies: string[];
    }
  | {
      kind: 'question';
      /** Fragerunde, in der die Frage erscheint. */
      id: string;
      blocks: TextBlock[];
      author_name?: string;
      /** Bis wann die Antwort kommt, wie die Kasse es zeigt. */
      until: string;
      currency: string;
      currencies: string[];
    };

/** Ein Kauf als Teil der Adresse, damit er den Wechsel von der eigenen Domain hierher übersteht (S-2). */
export const BUY_PARAM = 'kaufen';
const ID = '[0-9a-f-]{36}';
const BUY = new RegExp(
  `^(?:(tip)(?:[.](\\d{3,6}))?|(gift)[.](${ID})(?:[.](1|3|6|12))?|(tier)[.](${ID})[.](${ID})|(post|product|bundle|pass|course)[.](${ID}))[.](CHF|EUR|USD)(?:[.](${ID}))?$`,
);
export const writeItem = (item: BuyItem) =>
  [
    item.kind,
    'id' in item && item.id,
    'price_id' in item && item.price_id,
    'months' in item && item.months,
    'amount_minor' in item && item.amount_minor,
    item.currency,
    'seat' in item && item.seat,
  ]
    .filter(Boolean)
    .join('.');
export function readItem(text: string): BuyItem | null {
  const wish = /^wish\.([a-f0-9-]{36})\.(\d{4,5})\.(CHF|EUR|USD)$/.exec(text);
  if (wish) return { kind: 'wish', id: wish[1]!, amount_minor: Number(wish[2]), currency: wish[3]! };
  const [, tip, amount, gift, giftId, months, tier, tierId, price_id, kind, id, currency = '', seat] =
    BUY.exec(text) ?? [];
  if (seat && !tier && kind !== 'product') return null;
  if (tip) return { kind: 'tip', currency, ...(amount && { amount_minor: Number(amount) }) };
  if (gift)
    return {
      kind: 'gift',
      id: giftId!,
      ...(months && { months: Number(months) as GiftMonths }),
      currency,
      currencies: [currency],
    };
  if (tier) return { kind: 'tier', id: tierId!, price_id: price_id!, currency, ...(seat && { seat }) };
  return kind
    ? {
        kind: kind as 'post' | 'product' | 'bundle' | 'pass' | 'course',
        id: id!,
        currency,
        ...(seat && { seat }),
      }
    : null;
}
