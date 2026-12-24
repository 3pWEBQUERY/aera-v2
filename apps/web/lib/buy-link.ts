/** Was ein Knopf verkauft. Den Preis bestimmt die API, die Währung und bei Stufen der Preis sind nur der Startwert. */
export type BuyItem =
  | { kind: 'tier'; id: string; price_id: string; currency: string }
  | { kind: 'post' | 'product' | 'message_unlock'; id: string; currency: string }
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
const BUY = new RegExp(`^(?:(tip)|(tier)[.](${ID})[.](${ID})|(post|product)[.](${ID}))[.](CHF|EUR|USD)$`);
export const writeItem = (item: BuyItem) =>
  [item.kind, 'id' in item && item.id, 'price_id' in item && item.price_id, item.currency]
    .filter(Boolean)
    .join('.');
export function readItem(text: string): BuyItem | null {
  const [, tip, tier, tierId, price_id, kind, id, currency = ''] = BUY.exec(text) ?? [];
  if (tip) return { kind: 'tip', currency };
  if (tier) return { kind: 'tier', id: tierId!, price_id: price_id!, currency };
  return kind ? { kind: kind as 'post' | 'product', id: id!, currency } : null;
}
