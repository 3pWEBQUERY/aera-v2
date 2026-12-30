import { expect, it } from 'vitest';
import { aiExchangeRates, exchangeOn } from '../src/lib/ai-exchange';
import { createHarness } from './harness';

it('bildet CHF pro USD nur aus taggleichen EZB-Kursen im Zeitraum mit zehn Tagen Vorlauf', async () => {
  const h = await createHarness();
  try {
    const row = (day: string, quote: string, rate: number, source = 'ecb') => ({
      base: 'EUR',
      quote,
      rate,
      source,
      as_of: new Date(day),
    });
    const pair = (day: string) => [row(day, 'USD', 1.0662), row(day, 'CHF', 0.9242)];
    await h.db.fx_rates.createMany({
      data: [
        ...pair('2025-01-01'),
        ...pair('2025-01-02'),
        row('2025-01-08', 'USD', 1.05),
        row('2025-01-09', 'CHF', 0.91),
        row('2025-01-10', 'USD', 1.1),
        row('2025-01-10', 'CHF', 0.92, 'other'),
        row('2025-01-13', 'USD', 1.2),
        row('2025-01-13', 'CHF', 0.9),
        ...pair('2025-01-14'),
      ],
    });
    expect(await aiExchangeRates(h.db, '2025-01-12', '2025-01-13')).toEqual([
      { day: '2025-01-02', rate: 0.86681673232 },
      { day: '2025-01-13', rate: 0.75 },
    ]);
  } finally {
    await h.close();
  }
});

it('übernimmt am Wochenende den Freitagskurs und verwendet keine zukünftigen oder veralteten Werte', () => {
  const friday = { day: '2025-01-10', rate: 0.87 };
  const monday = { day: '2025-01-13', rate: 0.86 };
  const rates = [friday, monday];
  expect(exchangeOn([], '2025-01-10')).toBeNull();
  expect(exchangeOn(rates, '2025-01-09')).toBeNull();
  expect(exchangeOn(rates, '2025-01-12')).toEqual(friday);
  expect(exchangeOn(rates, '2025-01-13')).toEqual(monday);
  expect(exchangeOn(rates, '2025-01-23')).toEqual(monday);
  expect(exchangeOn(rates, '2025-01-24')).toBeNull();
});
