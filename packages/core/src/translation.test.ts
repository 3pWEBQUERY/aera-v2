import { expect, it } from 'vitest';
import { detectLocale, mapTexts, preferredLocale } from './translation';

it('übersetzt, was Besucher lesen, und lässt Adressen und Codes stehen', () => {
  const upper = (text: string) => text.toUpperCase();
  expect(
    mapTexts(
      { title: 'Fragen', items: [{ question: 'Wann?', answer: 'Bald', url: 'https://a.example' }], at: 'x' },
      upper,
    ),
  ).toEqual({
    title: 'FRAGEN',
    items: [{ question: 'WANN?', answer: 'BALD', url: 'https://a.example' }],
    at: 'x',
  });
  expect(mapTexts({ title: 'Rabatt', code: 'mira10', is_visible: true }, upper)).toEqual({
    title: 'RABATT',
    code: 'mira10',
    is_visible: true,
  });
});

it('gewichtet die Wunschsprachen des Browsers und erkennt regionale Varianten', () => {
  expect(detectLocale('zh-Hant, en;q=0.5, fr-CH;q=0.9')).toBe('fr');
  expect(detectLocale('PT-br, it;q=1')).toBe('pt');
  expect(detectLocale('de;q=0, es-MX;q=0.3, fr;q=0')).toBe('es');
  expect(detectLocale('xx, nl-BE, fr')).toBe('nl');
  expect(detectLocale('english, de;q=0, fr;q=5, es;q=-1, it;q=0.1')).toBe('it');
  expect(detectLocale('fr;q=0, *;q=0.5')).toBe('de');
  expect(detectLocale('de;q=0, *;q=0.5')).toBe('en');
  expect(detectLocale(undefined)).toBe('de');
});

it('übernimmt nur unterstützte Einstellungen und lässt die Automatik wieder zu', () => {
  expect(preferredLocale('es', 'fr-CH')).toBe('es');
  for (const invalid of ['auto', 'x', '__proto__', 'fr-CA', null])
    expect(preferredLocale(invalid, 'it-CH')).toBe('it');
});
