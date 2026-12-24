import { expect, it } from 'vitest';
import { mapTexts } from './translation';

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
