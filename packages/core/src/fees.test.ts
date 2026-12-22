import { expect, it } from 'vitest';
import { afterFee, FEES } from './fees';

it('zieht die Plattformgebühr ab', () => {
  expect(afterFee(150_000, FEES.standardBps)).toBe(142_500);
  expect(afterFee(150_000, FEES.comparisonBps)).toBe(135_000);
  expect(afterFee(1_010, FEES.standardBps)).toBe(959);
  expect(afterFee(0, FEES.standardBps)).toBe(0);
});
