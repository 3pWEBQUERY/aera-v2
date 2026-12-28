import { PAGE_LOCALES, type PageLocale } from '@aera/core/translation';

export function translatedUrl(url: string, locale: PageLocale) {
  const address = new URL(url);
  address.searchParams.set('sprache', locale);
  return address.href;
}

/** Die neutrale Adresse wählt nach Browsersprache. Nur veröffentlichte Fassungen miteinander verbinden. */
export function languageUrls(
  url: string,
  locale: PageLocale | null,
  locales: readonly PageLocale[] = PAGE_LOCALES,
) {
  if (locales.length < 2) return { canonical: url };
  return {
    canonical: locale && locales.includes(locale) ? translatedUrl(url, locale) : url,
    languages: {
      ...Object.fromEntries(locales.map((key) => [key, translatedUrl(url, key)])),
      'x-default': url,
    },
  };
}

export const platformEntries = (url: string) =>
  [url, ...PAGE_LOCALES.map((locale) => translatedUrl(url, locale))].map((url) => ({ url }));

/** Nur diese Inhalte übersetzt die API für Besucher. Beiträge und Diskussionen behalten ihre eigene Adresse. */
export const translatedPath = (path: string) =>
  path === '/' || /^\/(?:links(?:\/|$)|produkt\/|bundle\/|kurs\/)/.test(path);
