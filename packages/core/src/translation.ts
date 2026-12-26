/** Eine gemeinsame Auswahl für HTML, Konten, API und die Seiten der Creator. */
export const PAGE_LOCALES = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pt'] as const;
export type PageLocale = (typeof PAGE_LOCALES)[number];
export const isLocale = (value: unknown): value is PageLocale => PAGE_LOCALES.some((key) => key === value);

export const storedLocale = (value: unknown): PageLocale => (isLocale(value) ? value : 'de');

export const languageNames: Record<PageLocale, string> = {
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  nl: 'Nederlands',
  pt: 'Português',
};

export const formatLocale = (locale: string) =>
  locale === 'de' ? 'de-CH' : locale === 'en' ? 'en-GB' : locale;

export const htmlLocale = (locale: PageLocale) => (locale === 'de' ? 'de-CH' : locale);

/** Accept-Language ist schon bei der ersten Anfrage verfügbar. Gleiche Gewichte behalten ihre Reihenfolge. */
export function detectLocale(header: string | null | undefined): PageLocale {
  const choices = (header ?? '').split(',').flatMap((part) => {
    const match = part
      .trim()
      .match(/^([a-z]{2}|\*)(?:-[a-z0-9]{1,8})*(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i);
    const code = match?.[1]?.toLowerCase();
    return isLocale(code) || code === '*' ? [{ code, weight: Number(match?.[2] ?? 1) }] : [];
  });
  const fallback = PAGE_LOCALES.find((key) => !choices.some(({ code }) => code === key));
  for (const { code, weight } of choices.sort((a, b) => b.weight - a.weight)) {
    if (!weight) break;
    if (isLocale(code)) return code;
    if (fallback) return fallback;
  }
  return fallback ?? 'de';
}

export const preferredLocale = (choice: unknown, header: string | null | undefined) =>
  isLocale(choice) ? choice : detectLocale(header);

/** Ausgangsauswahl für bestehende Übersetzungen und ältere Clients ohne Zielsprache. */
export const otherLocale = (locale: string): PageLocale => (locale === 'en' ? 'de' : 'en');

/** Etwas mehr als der längste Text einer Seite, weil Übersetzungen länger ausfallen können. */
export const TRANSLATION_MAX = 6000;

/** Felder eines Abschnitts oder Bausteins, die Besucher lesen. Adressen, Codes und Namen bleiben, wie sie sind. */
const KEYS = ['title', 'text', 'note', 'question', 'answer', 'place', 'alt', 'label', 'quote', 'items'];

const sorted = (content: object): [string, unknown][] =>
  Object.entries(content).sort(([a], [b]) => KEYS.indexOf(a) - KEYS.indexOf(b));

/** Wendet `change` auf jeden lesbaren Text an, in der Reihenfolge auf der Seite und auch in den Einträgen einer Liste. */
export function mapTexts<T extends object>(content: T, change: (text: string) => string): T {
  return Object.fromEntries(
    // Die Datenbank ordnet Felder nach ihrer Länge.
    sorted(content).map(([key, value]) => {
      if (typeof value === 'string' && KEYS.includes(key)) return [key, change(value)];
      if ((key === 'items' || key === 'menu') && Array.isArray(value))
        return [
          key,
          value.map((item: unknown) =>
            item !== null && typeof item === 'object' ? mapTexts(item, change) : item,
          ),
        ];
      return [key, value];
    }),
  ) as T;
}
