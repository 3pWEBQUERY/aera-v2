import type { MemberFilter } from '@aera/core/members';

/** Namen der Filter in der Adresse der Seite. */
const NAMES = {
  status: 'status',
  tier_id: 'stufe',
  min_months: 'monate',
  at_risk: 'sinkt',
  purchase: 'kauf',
  product_id: 'produkt',
  query: 'suche',
} as const;
const KEYS = Object.keys(NAMES) as (keyof typeof NAMES)[];

export const fromAddress = (params: Record<string, unknown>) =>
  Object.fromEntries(KEYS.flatMap((key) => (params[NAMES[key]] ? [[key, params[NAMES[key]]]] : [])));

export function membersPath(filter: MemberFilter, cursor?: string) {
  const given = KEYS.flatMap((key) => (filter[key] ? [[NAMES[key], String(filter[key])]] : []));
  if (cursor) given.push(['cursor', cursor]);
  return given.length ? `/studio/mitglieder?${new URLSearchParams(given)}` : '/studio/mitglieder';
}

/** Dieselbe Auswahl, unabhängig von der Reihenfolge und von leeren Angaben. */
export const sameFilter = (a: MemberFilter, b: MemberFilter) => membersPath(a) === membersPath(b);
