/** Übersetzung einer Creator-Seite (S-8), Regeln für API und Web. */
export const PAGE_LOCALES = ['de', 'en'] as const;
export type PageLocale = (typeof PAGE_LOCALES)[number];
export const otherLocale = (locale: string): PageLocale => (locale === 'en' ? 'de' : 'en');
/** Etwas mehr als der längste Text einer Seite, weil Übersetzungen länger ausfallen können. */
export const TRANSLATION_MAX = 6000;

/** Felder eines Abschnitts oder Bausteins, die Besucher lesen. Adressen, Codes und Namen bleiben, wie sie sind. */
const KEYS = ['title', 'text', 'note', 'question', 'answer', 'place', 'alt', 'items'];

const sorted = (content: object): [string, unknown][] =>
  Object.entries(content).sort(([a], [b]) => KEYS.indexOf(a) - KEYS.indexOf(b));

/** Wendet `change` auf jeden lesbaren Text an, in der Reihenfolge auf der Seite und auch in den Einträgen einer Liste. */
export function mapTexts<T extends object>(content: T, change: (text: string) => string): T {
  return Object.fromEntries(
    // Die Datenbank ordnet Felder nach ihrer Länge.
    sorted(content).map(([key, value]) => {
      if (typeof value === 'string' && KEYS.includes(key)) return [key, change(value)];
      if (key === 'items' && Array.isArray(value))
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
