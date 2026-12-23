import { describe, expect, it } from 'vitest';
import { afterFee, FEES, splitPayment } from './fees';

it('zieht die Plattformgebühr ab', () => {
  expect(afterFee(150_000, FEES.standardBps)).toBe(142_500);
  expect(afterFee(150_000, FEES.comparisonBps)).toBe(135_000);
  expect(afterFee(1_010, FEES.standardBps)).toBe(959);
  expect(afterFee(0, FEES.standardBps)).toBe(0);
});

describe('splitPayment', () => {
  it('verteilt das Rechenbeispiel aus dem PRD', () => {
    expect(splitPayment({ gross: 1000, tax: 0, processingFee: 59, feeBps: 500 })).toEqual({
      platformFee: 50,
      creatorNet: 891,
    });
  });
  it('rechnet die Gebühr auf dem Betrag ohne Steuer', () => {
    expect(splitPayment({ gross: 1190, tax: 190, processingFee: 60, feeBps: 200 })).toEqual({
      platformFee: 20,
      creatorNet: 920,
    });
  });
});
