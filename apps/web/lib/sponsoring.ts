import { CURRENCIES, CREATOR_TYPES, type Currency } from '@aera/core/onboarding';
import { parsePrice, priceText } from './money';

/** Group only full blocks of three. A decimal mark never silently turns into a thousands separator. */
export function sponsorPrice(text: string) {
  return parsePrice(text.trim().replace(/^(\d{1,3})['’ \u00a0\u202f](\d{3})(?=$|[.,]\d{1,2}$)/, '$1$2'));
}
export function inLanguage(href: string, de: boolean) {
  const url = new URL(href);
  url.searchParams.set('sprache', de ? 'de' : 'en');
  return url.href;
}
export const budgetKey = 'ovateo.sponsoring.budget.v1';
type Limits = Partial<Record<Currency, string>>;
export function restoreBudget(stored: string | null, initial: Currency = 'CHF') {
  const limits: Limits = {};
  let currency = initial,
    parts = '1';
  try {
    const data = JSON.parse(stored ?? '{}');
    for (const c of CURRENCIES) {
      if (typeof data?.[c] === 'string' && sponsorPrice(data[c])) limits[c] = data[c];
    }
    currency =
      CURRENCIES.find((c) => c === data?.currency) ??
      (limits[initial] ? initial : CURRENCIES.find((c) => limits[c])) ??
      initial;
    if (typeof data?.parts === 'string' && /^[1-9]\d?$/.test(data.parts)) parts = data.parts;
  } catch {
    /* Ignore corrupt tab data. */
  }
  return { limits, currency, parts };
}
export function catalogueLink(base: string, currency: Currency, limit?: number) {
  const url = new URL(base);
  url.searchParams.set('waehrung', currency);
  if (limit && limit > 0) url.searchParams.set('preis', priceText(limit));
  return url.href;
}
export const fields = [
  'brand',
  'goal',
  'audience',
  'deliverables',
  'timing',
  'budget',
  'rights',
  'field',
] as const;
export type Draft = Partial<Record<(typeof fields)[number], string>>;
export function readDraft(value: unknown): Draft {
  const out: Draft = {};
  if (!value || typeof value !== 'object') return out;
  for (const key of fields) {
    const entry = (value as Draft)[key];
    if (typeof entry === 'string' && !entry.includes('\0')) out[key] = entry.slice(0, 1200);
  }
  return out;
}
export function campaignInputs(draft: Draft) {
  const budget = (draft.budget ?? '').toUpperCase().trim();
  const currency = CURRENCIES.find((c) => budget.startsWith(c) || budget.endsWith(c));
  const amount = sponsorPrice(currency ? budget.replace(currency, '') : budget);
  const field = CREATOR_TYPES.find((x) => x === draft.field);
  return {
    brand: draft.brand ?? '',
    field,
    brief: [draft.goal, draft.audience].filter(Boolean).join('\n\n'),
    deliverables: [draft.deliverables, draft.timing].filter(Boolean).join('\n\n'),
    rights: draft.rights ?? '',
    currency: currency ?? 'CHF',
    budget: amount ?? 0,
  };
}

export const importLimit = 2800;
export function rankMatches(items: import('@aera/core/ecosystem').SponsoringPackage[], draft: Draft) {
  const words = new Set(
    [draft.goal, draft.audience, draft.deliverables]
      .join(' ')
      .toLowerCase()
      .match(/[\p{L}\p{N}]{4,}/gu) ?? [],
  );
  const ranked = items
    .map((item) => {
      const text = [item.title, item.description, item.name, ...item.fields].join(' ').toLowerCase();
      return { item, terms: [...words].filter((w) => text.includes(w)) };
    })
    .sort(
      (a, b) =>
        b.terms.length - a.terms.length ||
        a.item.amount_minor - b.item.amount_minor ||
        a.item.delivery_days - b.item.delivery_days ||
        a.item.id.localeCompare(b.item.id),
    );
  return ranked
    .filter(({ item }, i) => ranked.findIndex((x) => x.item.handle === item.handle) === i)
    .slice(0, 3);
}

// Keep just the best three distinct creators between pages. This is equivalent to
// ranking the whole catalogue at once but avoids retaining every public listing.
export async function rankCatalogue(
  draft: Draft,
  load: (page: number) => Promise<import('@aera/core/ecosystem').PackageResult>,
  progress?: (count: number) => void,
) {
  let best: ReturnType<typeof rankMatches> = [];
  let count = 0;
  for (let page = 1; ; page++) {
    const result = await load(page);
    count += result.items.length;
    best = rankMatches([...best.map((x) => x.item), ...result.items], draft);
    progress?.(count);
    if (!result.more || !result.items.length) return best;
  }
}
