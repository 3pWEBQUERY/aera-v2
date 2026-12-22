import { priceText } from './money';
import type { PostDraft, SalesSettings } from './types';

export type Who = 'public' | 'follower' | 'tier' | 'purchase';

/** Zugang und Preis so, wie die Felder des Editors sie brauchen. `usable`: Stufen, die es noch gibt. */
export function salesFields(sales: Partial<SalesSettings>, usable: string[], currency: string) {
  const kinds = sales.access?.map((rule) => rule.kind) ?? ['public'];
  const own = sales.access?.flatMap((rule) => rule.tier_id ?? []) ?? [];
  const chosen = own.length ? own.filter((id) => usable.includes(id)) : usable;
  const who = (['public', 'follower', 'tier', 'purchase'] as const).find((kind) => kinds.includes(kind))!;
  const price = sales.prices?.find((p) => p.currency === currency);
  return {
    // Ohne Stufen bleibt der Einzelkauf: Er verlangt einen Preis und öffnet nichts aus Versehen.
    who: who === 'tier' && !usable.length ? 'purchase' : who,
    chosen,
    single: kinds.includes('purchase'),
    free: price?.model === 'pay_what_you_want',
    price: price ? priceText(price.amount_minor) : '',
    suggested: price?.suggested_minor ? priceText(price.suggested_minor) : '',
    visibility: sales.locked_visibility ?? ('blurred' as const),
  };
}
export type SalesForm = Omit<ReturnType<typeof salesFields>, 'who' | 'visibility'> & {
  who: Who;
  visibility: PostDraft['locked_visibility'];
};
