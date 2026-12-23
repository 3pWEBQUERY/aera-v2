import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const day = (ago: number) => new Date(new Date(Date.now() - ago * 24 * 3600_000).toISOString().slice(0, 10));
const rates = (as_of: Date, CHF: number, USD: number) =>
  h.db.fx_rates.createMany({
    data: Object.entries({ CHF, USD }).map(([quote, rate]) => ({
      base: 'EUR',
      quote,
      rate,
      source: 'ecb',
      as_of,
    })),
  });

it('rechnet mit dem jüngsten Kurs um und rundet auf 50 Rappen', async () => {
  const user = await h.signIn('mira@example.com');
  const suggest = (amount_minor: number, currency = 'CHF') =>
    user.request('POST', '/v1/price-suggestions', { amount: { amount_minor, currency } });

  expect((await suggest(900)).json().code).toBe('rates_unavailable');
  await rates(day(30), 2, 2);
  expect((await suggest(900)).statusCode).toBe(409);
  await rates(day(3), 1, 1);
  await rates(day(1), 0.9277, 1.0707);

  const nine = await suggest(900);
  expect(nine.statusCode).toBe(200);
  expect(nine.json()).toEqual({
    // 9.70 und 10.39
    suggestions: [
      { currency: 'EUR', amount_minor: 950 },
      { currency: 'USD', amount_minor: 1050 },
    ],
    rate_date: day(1).toISOString().slice(0, 10),
  });
  // 0.93 läge unter dem kleinsten Preis, 1070.70 über dem höchsten.
  expect((await suggest(100, 'EUR')).json().suggestions[0]).toEqual({ currency: 'CHF', amount_minor: 100 });
  expect((await suggest(100_000, 'EUR')).json().suggestions[1].amount_minor).toBe(100_000);
  expect((await suggest(99)).statusCode).toBe(422);
  expect((await suggest(900, 'GBP')).statusCode).toBe(422);
  expect(
    (
      await h
        .browser()
        .request('POST', '/v1/price-suggestions', { amount: { amount_minor: 900, currency: 'CHF' } })
    ).statusCode,
  ).toBe(401);
});
