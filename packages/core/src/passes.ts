import type { Locale } from './queues';

/** Zeitpass (E-8): So lange öffnet er alle Beiträge eines Creators. */
export const PASS_HOURS = [24, 168] as const;
export type PassHours = (typeof PASS_HOURS)[number];

const times = { de: { 24: '24 Stunden', 168: '7 Tage' }, en: { 24: '24 hours', 168: '7 days' } };
export const passTime = (locale: Locale, hours: number) => times[locale][hours as PassHours];
/** Steht in der Kasse, auf dem Beleg und in den Einnahmen. */
export const passLabel = (locale: Locale, hours: number) =>
  `${locale === 'de' ? 'Zeitpass für' : 'Pass for'} ${passTime(locale, hours)}`;

/** Bundle (E-9): Produkte je Bundle. */
export const BUNDLE_MIN = 2;
export const BUNDLE_MAX = 20;
/** Höchstens so viele andere machen bei einem gemeinsamen Bundle mit (P-2). */
export const BUNDLE_PARTNERS_MAX = 5;
