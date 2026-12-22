import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import type { creators, DbLike, prices } from '@aera/db';
import { z } from 'zod';
import type { Auth } from '../plugins/sessions';
import { invalidField } from './problem';

/** Freie Preiswahl und Jahrespreise der Produkte folgen mit dem Studio; hier zählt der Festpreis. */
const priceInput = (interval: z.ZodType<'once' | 'month' | 'year'>) =>
  z.strictObject({
    currency: z.enum(['CHF', 'EUR', 'USD']),
    model: z.literal('fixed'),
    amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
    suggested_minor: z.null().optional(),
    billing_interval: interval,
  });
export const tierPrices = z.array(priceInput(z.enum(['month', 'year']))).max(6);
export const productPrices = z.array(priceInput(z.literal('once'))).max(3);
type PriceInput = z.infer<typeof tierPrices>[number] | z.infer<typeof productPrices>[number];

/** Schema `Price` aus openapi.yaml. */
export const priceView = (price: prices) => ({
  id: price.id,
  currency: price.currency,
  model: price.model,
  amount_minor: Number(price.amount_minor),
  suggested_minor: price.suggested_minor === null ? null : Number(price.suggested_minor),
  billing_interval: price.billing_interval,
  valid_from: price.valid_from,
});

export const currentPrices = {
  where: { valid_until: null },
  orderBy: [{ currency: 'asc' as const }, { billing_interval: 'asc' as const }],
};

const key = (p: { currency: string; billing_interval: string }) => `${p.currency}/${p.billing_interval}`;
const summary = (p: { currency: string; billing_interval: string; amount_minor: number | bigint }) => ({
  currency: p.currency,
  billing_interval: p.billing_interval,
  amount_minor: Number(p.amount_minor),
});

/**
 * Ersetzt die geltenden Preise. Ein Preis wird nie geändert: Der alte endet, ein neuer beginnt. So behalten laufende
 * Abos ihren Preis (V-7).
 */
export async function setPrices(
  db: DbLike,
  creator: creators,
  auth: Auth,
  target: { type: 'tier' | 'product'; id: string },
  wanted: PriceInput[],
) {
  if (new Set(wanted.map(key)).size !== wanted.length) {
    throw invalidField('prices', 'duplicate', 'Jede Währung hat je Zeitraum einen Preis');
  }
  const owner = target.type === 'tier' ? { tier_id: target.id } : { product_id: target.id };
  const current = await db.prices.findMany({ where: { ...owner, valid_until: null } });
  const same = (a: (typeof current)[number], b: PriceInput) =>
    key(a) === key(b) && Number(a.amount_minor) === b.amount_minor && a.model === b.model;
  const ended = current.filter((c) => !wanted.some((w) => same(c, w)));
  const added = wanted.filter((w) => !current.some((c) => same(c, w)));
  if (!ended.length && !added.length) return;
  // Die Uhr der Datenbank zählt, denn sie hat auch valid_from gesetzt.
  for (const { id } of ended)
    await db.$executeRaw`update prices set valid_until = clock_timestamp() where id = ${id}::uuid`;
  await db.prices.createMany({
    data: added.map(({ currency, billing_interval, amount_minor }) => ({
      creator_id: creator.id,
      ...owner,
      currency,
      billing_interval,
      amount_minor,
      created_by: auth.userId,
    })),
  });
  await db.sales_settings_log.create({
    data: {
      creator_id: creator.id,
      target_type: target.type,
      target_id: target.id,
      changed_by: auth.userId,
      before: { prices: current.map(summary) },
      after: { prices: wanted.map(summary) },
    },
  });
}
