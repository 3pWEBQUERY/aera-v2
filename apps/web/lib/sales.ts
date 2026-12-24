import { opensLater } from '@aera/core/page';
import { addDays, toLocal } from '@aera/core/time';
import { priceText } from './money';
import { rulesForm } from './sales-rules';
import type { PostDraft, SalesSettings } from './types';

export type Who = 'public' | 'follower' | 'tier' | 'purchase';
/** Für wen sich ein Beitrag für Stufen später öffnet (I-4). «tiers» sind alle Stufen, die nicht gewählt sind. */
export type LaterFor = 'public' | 'follower' | 'tiers';
export interface Later {
  for: LaterFor;
  day: string;
  time: string;
}
/** Vorschlag, wenn jemand den früheren Zugang einschaltet: eine Woche. */
export const inAWeek = (zone: string): Later => ({
  for: 'public',
  day: addDays(toLocal(new Date(), zone).day, 7),
  time: '18:00',
});

/** Zugang und Preis so, wie die Felder des Editors sie brauchen. `usable`: Stufen, die es noch gibt. */
export function salesFields(sales: Partial<SalesSettings>, usable: string[], currency: string, zone = 'UTC') {
  const now = sales.access?.filter((rule) => !opensLater(rule));
  const next = sales.access?.find(opensLater);
  const later: Later | null = next
    ? {
        for: next.kind === 'tier' ? 'tiers' : (next.kind as LaterFor),
        ...toLocal(next.available_from!, zone),
      }
    : null;
  const kinds = now?.map((rule) => rule.kind) ?? ['public'];
  const own = now?.flatMap((rule) => rule.tier_id ?? []) ?? [];
  const chosen = own.length ? own.filter((id) => usable.includes(id)) : usable;
  const who = (['public', 'follower', 'tier', 'purchase'] as const).find((kind) => kinds.includes(kind))!;
  const price = sales.prices?.find((p) => p.currency === currency);
  return {
    // Ohne Stufen bleibt der Einzelkauf: Er verlangt einen Preis und öffnet nichts aus Versehen.
    who: who === 'tier' && !usable.length ? 'purchase' : who,
    chosen,
    later,
    single: kinds.includes('purchase'),
    free: price?.model === 'pay_what_you_want',
    price: price ? priceText(price.amount_minor) : '',
    suggested: price?.suggested_minor ? priceText(price.suggested_minor) : '',
    visibility: sales.locked_visibility ?? ('blurred' as const),
    rules: rulesForm(sales.sales_rules, zone),
    /** Regeln beim Öffnen: Ein altes Datum darf stehen bleiben. */
    known: sales.sales_rules,
  };
}
export type SalesForm = Omit<ReturnType<typeof salesFields>, 'who' | 'visibility'> & {
  who: Who;
  visibility: PostDraft['locked_visibility'];
};
