import { expect, it } from 'vitest';
import { promoCode, reduced } from './promo';

it('macht aus jeder Schreibweise denselben Code', () => {
  expect(promoCode.parse(' sommer 24 ')).toBe('SOMMER24');
  expect(promoCode.parse('Neu-2027')).toBe('NEU-2027');
  for (const wrong of ['ab', '-abc', 'ÄPFEL', 'a_b_c', 'x'.repeat(31)]) {
    expect(promoCode.safeParse(wrong).success).toBe(false);
  }
});

it('lässt den kleinsten Preis stehen', () => {
  expect(reduced(450, 20, 100)).toBe(360);
  expect(reduced(450, 90, 100)).toBe(100);
  expect(reduced(100, 50, 100)).toBe(100);
});
