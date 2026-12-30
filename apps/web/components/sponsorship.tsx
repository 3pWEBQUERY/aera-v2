'use client';
import type { Locale } from '@/messages';
import { useLocale } from './i18n';

const ad = {
  de: 'Anzeige',
  en: 'Sponsored',
  es: 'Publicidad',
  fr: 'Publicité',
  it: 'Pubblicità',
  nl: 'Advertentie',
  pt: 'Publicidade',
} satisfies Record<Locale, string>;

/** Die Kennzeichnung bleibt auch bei ausgeblendetem Titel, Datum oder Auszug sichtbar. */
export function Sponsorship({ name, locale }: { name?: string; locale?: Locale }) {
  const language = useLocale();
  return name ? (
    <small
      className="sponsorship"
      style={{
        display: 'block',
        fontSize: '0.8125rem',
        lineHeight: 1.45,
        fontWeight: 600,
        overflowWrap: 'anywhere',
      }}
    >
      {ad[locale ?? language]} · {name}
    </small>
  ) : null;
}
