import type { PageLocale as Locale } from './translation';

/** Zeitpass (E-8): So lange öffnet er alle Beiträge eines Creators. */
export const PASS_HOURS = [24, 168] as const;
export type PassHours = (typeof PASS_HOURS)[number];

const times = {
  de: { pass: 'Zeitpass für', 24: '24 Stunden', 168: '7 Tage' },
  en: { pass: 'Pass for', 24: '24 hours', 168: '7 days' },
  es: { pass: 'Pase de', 24: '24 horas', 168: '7 días' },
  fr: { pass: 'Pass de', 24: '24 heures', 168: '7 jours' },
  it: { pass: 'Pass di', 24: '24 ore', 168: '7 giorni' },
  nl: { pass: 'Pas voor', 24: '24 uur', 168: '7 dagen' },
  pt: { pass: 'Passe de', 24: '24 horas', 168: '7 dias' },
};
export const passTime = (locale: Locale, hours: number) => times[locale][hours as PassHours];
/** Steht in der Kasse, auf dem Beleg und in den Einnahmen. */
export const passLabel = (locale: Locale, hours: number) =>
  `${times[locale].pass} ${passTime(locale, hours)}`;

/** Bundle (E-9): Produkte je Bundle. */
export const BUNDLE_MIN = 2;
export const BUNDLE_MAX = 20;
/** Höchstens so viele andere machen bei einem gemeinsamen Bundle mit (P-2). */
export const BUNDLE_PARTNERS_MAX = 5;
