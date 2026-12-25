import { PAGE_LOCALES } from '@aera/core/translation';
import { expect, it } from 'vitest';
import { mailTexts, translations } from '../src/mail-texts';
import { renderEmail } from '../src/email';
import { markText } from '../src/watermark';

it('übersetzt alle Mailtexte mit genau denselben Platzhaltern', () => {
  const keys = Object.keys(translations.es).sort();
  const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort();
  for (const [locale, copy] of Object.entries(translations)) {
    expect(Object.keys(copy).sort()).toEqual(keys);
    for (const [source, text] of Object.entries(copy)) {
      expect(text.trim(), locale + ' ' + source).not.toBe('');
      expect(slots(text), locale + ' ' + source).toEqual(slots(source));
    }
  }
});

it('setzt Namen wörtlich ein, auch bei umgestellten Platzhaltern, und maskiert erst im HTML', () => {
  const name = 'Jo <&> {1} $&';
  const messages = mailTexts('Hallo', (tr) => tr('{0} replied in “{1}”', name, 'Atelier'));
  expect(messages.es).toBe(name + ' respondió en «Atelier»');
  const discount = mailTexts('Rabatt', (tr) =>
    tr('You pay {0}% less for the first {1} months. The discount is valid for {2} days.', 20, 3, 7),
  );
  expect(discount.nl).toBe('Je betaalt de eerste 3 maanden 20% minder. De korting is 7 dagen geldig.');
  for (const locale of PAGE_LOCALES) {
    const mail = renderEmail(locale, 'https://ovateo.example/', {
      subject: messages[locale],
      intro: ['', name, ''],
      button: 'Ovateo',
      note: discount[locale],
    });
    expect(mail.html).toContain(`<html lang="${locale}">`);
    expect(mail.html).toContain('Jo &#60;&#38;&#62; {1} $&#38;');
    expect(mail.text).toContain(name);
  }
});

it('kennzeichnet persönliche Kopien in allen Sprachen', () => {
  const mark = { code: 'ABCD1234', name: 'Léa' };
  expect(PAGE_LOCALES.map((locale) => markText({ ...mark, locale }))).toEqual([
    'Persönliche Kopie für Léa · ABCD-1234',
    'Personal copy for Léa · ABCD-1234',
    'Copia personal para Léa · ABCD-1234',
    'Exemplaire personnel de Léa · ABCD-1234',
    'Copia personale di Léa · ABCD-1234',
    'Persoonlijke kopie voor Léa · ABCD-1234',
    'Cópia pessoal de Léa · ABCD-1234',
  ]);
});
