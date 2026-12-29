import { describe, expect, it } from 'vitest';
import { duration, elapsed, median } from './admin-pilot';

describe('Begleitzeiten', () => {
  const item = {
    registered_at: '2026-03-28T23:30:00Z',
    published_at: '2026-03-28T23:43:00Z',
    first_sale_at: null,
    payout_received_on: '2026-03-30',
  };
  it('misst Veröffentlichung exakt, fehlende Verkäufe gar nicht und Gutschriften in Zürcher Kalendertagen', () => {
    expect(elapsed(item, 'published_at')).toBe(13 * 60_000);
    expect(elapsed(item, 'first_sale_at')).toBeNull();
    expect(elapsed(item, 'payout_received_on')).toBe(86_400_000);
    expect(elapsed({ ...item, payout_received_on: '2026-03-29' }, 'payout_received_on')).toBe(0);
    expect(elapsed({ ...item, payout_received_on: '2026-03-28' }, 'payout_received_on')).toBeNull();
  });

  it('unterscheidet fehlende Messungen von null und einem halben Tag', () => {
    expect(median([null, null])).toBeNull();
    expect(median([1, 3, null, 5])).toBe(3);
    expect(median([null, 1, 0])).toBe(0.5);
    expect(duration(43_200_000, 'en', true)).toContain('0.5 d');
    expect(duration(4999, 'de')).toContain('4.999');
  });
});
