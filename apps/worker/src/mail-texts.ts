import type { PageLocale } from '@aera/core/translation';
import es from './mail/es.json';
import fr from './mail/fr.json';
import it from './mail/it.json';
import nl from './mail/nl.json';
import pt from './mail/pt.json';

type Language = Exclude<PageLocale, 'de'>;
type Phrase = keyof typeof es;
export const translations = { es, fr, it, nl, pt } satisfies Record<
  Exclude<Language, 'en'>,
  Record<Phrase, string>
>;

type Slots<S extends string> = S extends `${string}{${number}}${infer Rest}` ? [unknown, ...Slots<Rest>] : [];
type Translate = <S extends Phrase>(source: S, ...values: Slots<S>) => string;

/** Nur Vorlagentexte übersetzen. Eingesetzte Namen, Beträge und Links nie erneut auswerten. */
function translator(locale: Language): Translate {
  return (source, ...values) => {
    const text = locale === 'en' ? source : translations[locale][source];
    return text.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)]));
  };
}

/** Bestehende deutsche Fassung und gemeinsame Varianten für die anderen Sprachen. */
export function mailTexts<T>(
  de: T,
  translated: (tr: Translate, language: Language) => T,
): Record<PageLocale, T> {
  const build = (locale: Language) => translated(translator(locale), locale);
  return {
    de,
    en: build('en'),
    es: build('es'),
    fr: build('fr'),
    it: build('it'),
    nl: build('nl'),
    pt: build('pt'),
  };
}
