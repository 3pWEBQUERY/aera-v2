import { expect, it } from 'vitest';
import { cleanGiftCode, giftAmount } from './gifts';

it('rechnet ein Jahr zum Jahrespreis, wenn er günstiger ist', () => {
  expect(giftAmount(800, null, 12)).toBe(9600);
  expect(giftAmount(800, 8000, 12)).toBe(8000);
  expect(giftAmount(800, 12_000, 12)).toBe(9600);
  expect(giftAmount(800, 8000, 3)).toBe(2400);
});

it('liest einen Code, wie ihn jemand abtippt', () => {
  expect(cleanGiftCode(' abcd efgh-jkmn')).toBe('ABCD-EFGH-JKMN');
  expect(cleanGiftCode('')).toBe('');
});
