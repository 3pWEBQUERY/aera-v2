import type { PageLocale } from '@aera/core/translation';
import type { de } from './de';

export type Messages = typeof de;
export type Locale = PageLocale;

// Die weiteren Sprachen werden erst auf Anfrage geladen. Pro Sprache dieselbe Promise für React.use.
const loaders: Record<Locale, () => Promise<Messages>> = {
  de: () => import('./de').then((m) => m.de),
  en: () => import('./en').then((m) => m.en),
  es: () => import('./es').then((m) => m.es),
  fr: () => import('./fr').then((m) => m.fr),
  it: () => import('./it').then((m) => m.it),
  nl: () => import('./nl').then((m) => m.nl),
  pt: () => import('./pt').then((m) => m.pt),
};

const catalogs = new Map<Locale, Promise<Messages>>();
export function loadMessages(locale: Locale) {
  const cached = catalogs.get(locale);
  if (cached) return cached;
  const loading = loaders[locale]().catch((error) => {
    catalogs.delete(locale);
    throw error;
  });
  catalogs.set(locale, loading);
  return loading;
}

/** Text zu einem Fehlercode der API. */
export const errorText = (t: Messages, code: string) =>
  (t.errors as Record<string, string>)[code] ?? t.errors.internal_error;
