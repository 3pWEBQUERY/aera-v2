import type { PageLocale } from './translation';
/** Geschenke: Mitgliedschaften (E-10) und Beiträge (V-14). Regeln, die API und Web gemeinsam nutzen. */

export const GIFT_MONTHS = [1, 3, 6, 12] as const;
export type GiftMonths = (typeof GIFT_MONTHS)[number];
export const GIFT_NAME_MAX = 80;
export const GIFT_MESSAGE_MAX = 300;

/** Ein Jahr kostet so viel wie im Jahresabo, wenn es eines gibt, sonst zählt der Monatspreis. */
export const giftAmount = (monthly: number, yearly: number | null, months: number) =>
  months === 12 && yearly !== null ? Math.min(yearly, monthly * 12) : monthly * months;

export const giftPath = (code: string) => `/geschenk/${code}`;

/** Gross und mit Bindestrichen, damit «abcd efgh jkmn» derselbe Code ist. */
export const cleanGiftCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/(.{4})(?=.)/g, '$1-');

const giftNames = {
  de: ['Geschenk', 'Monat', 'Monate'],
  en: ['Gift', 'month', 'months'],
  es: ['Regalo', 'mes', 'meses'],
  fr: ['Cadeau', 'mois', 'mois'],
  it: ['Regalo', 'mese', 'mesi'],
  nl: ['Cadeau', 'maand', 'maanden'],
  pt: ['Presente', 'mês', 'meses'],
} as const;
/** Name auf Beleg, Kaufliste und in den Einnahmen. */
export function giftLabel(locale: PageLocale, name: string, months?: number | null) {
  const [gift, one, many] = giftNames[locale];
  const label = `${gift}${locale === 'fr' ? ' ' : ''}: ${name}`;
  return months ? `${label}, ${months} ${months === 1 ? one : many}` : label;
}
