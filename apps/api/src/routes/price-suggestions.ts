import { CURRENCIES, PRICE_MAX, PRICE_MIN, type Currency } from '@aera/core/onboarding';
import { z } from 'zod';
import { Problem } from '../lib/problem';
import type { App } from '../plugins/validation';

const body = z.strictObject({
  amount: z.strictObject({
    amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
    currency: z.enum(CURRENCIES),
  }),
});
/** Länger ruht die EZB nie. Ist der Kurs älter, kommt beim Worker keiner mehr an. */
const MAX_AGE_DAYS = 10;
/** Preise enden auf .00 oder .50. */
const STEP = 50;

/** Umrechnungsvorschlag nach dem jüngsten Tageskurs der EZB (E-7). */
export async function priceSuggestionRoutes(app: App) {
  const { db } = app.ctx;

  app.post('/price-suggestions', { config: { access: 'user' }, schema: { body } }, async (request) => {
    const { amount_minor, currency } = request.body.amount;
    const rows = await db.fx_rates.findMany({
      where: { base: 'EUR', as_of: { gte: new Date(Date.now() - MAX_AGE_DAYS * 24 * 3600_000) } },
      orderBy: { as_of: 'desc' },
    });
    const newest = rows[0]?.as_of;
    const rate = (wanted: Currency) =>
      wanted === 'EUR'
        ? 1
        : Number(rows.find((r) => r.quote === wanted && r.as_of.getTime() === newest?.getTime())?.rate);
    if (!newest || CURRENCIES.some((c) => !rate(c)))
      throw new Problem(409, 'rates_unavailable', 'Im Moment gibt es keinen aktuellen Kurs');
    return {
      suggestions: CURRENCIES.filter((c) => c !== currency).map((c) => ({
        currency: c,
        amount_minor: Math.min(
          PRICE_MAX,
          Math.max(PRICE_MIN, Math.round((amount_minor / rate(currency)) * (rate(c) / STEP)) * STEP),
        ),
      })),
      rate_date: newest.toISOString().slice(0, 10),
    };
  });
}
