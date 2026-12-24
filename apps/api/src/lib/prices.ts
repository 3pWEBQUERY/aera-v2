import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import type { creators, DbLike, prices } from '@aera/db';
import { z } from 'zod';
import type { Auth } from '../plugins/sessions';
import { invalidField } from './problem';

const priceInput = (interval: z.ZodType<'once' | 'month' | 'year'>) =>
  z.strictObject({
    currency: z.enum(['CHF', 'EUR', 'USD']),
    model: z.literal('fixed'),
    amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
    suggested_minor: z.null().optional(),
    billing_interval: interval,
  });
const amount = z.number().int().min(PRICE_MIN).max(PRICE_MAX);
/** Beiträge, Produkte und Kurse gibt es auch zur freien Preiswahl; dann ist der Betrag der Mindestpreis (V-2, E-4). */
export const oncePrices = z
  .array(
    z.discriminatedUnion('model', [
      priceInput(z.literal('once')),
      z
        .strictObject({
          currency: z.enum(['CHF', 'EUR', 'USD']),
          model: z.literal('pay_what_you_want'),
          amount_minor: amount,
          suggested_minor: amount.nullable().optional(),
          billing_interval: z.literal('once'),
        })
        .refine((p) => !p.suggested_minor || p.suggested_minor >= p.amount_minor, {
          path: ['suggested_minor'],
          message: 'Der Vorschlag liegt unter dem Mindestpreis',
        }),
    ]),
  )
  .max(3);
/** Bundles und Zeitpässe haben einen festen Preis je Währung (E-8, E-9). */
export const fixedPrices = z.array(priceInput(z.literal('once'))).max(3);
export const tierPrices = z.array(priceInput(z.enum(['month', 'year']))).max(6);
type PriceInput = z.infer<typeof tierPrices>[number] | z.infer<typeof oncePrices>[number];

/** Günstigerer Preis neben dem normalen, Feld `sale` im Schema `Price`. */
interface Sale {
  name: string;
  amount_minor: number;
  ends_at: Date | string | null;
  months: number | null;
  /** So viele Käufe gelten noch zu diesem Preis. */
  left: number | null;
}

/** Schema `Price` aus openapi.yaml. */
export const priceView = (price: prices, sale?: Sale | null) => ({
  id: price.id,
  currency: price.currency,
  model: price.model,
  amount_minor: Number(price.amount_minor),
  suggested_minor: price.suggested_minor === null ? null : Number(price.suggested_minor),
  billing_interval: price.billing_interval,
  valid_from: price.valid_from,
  ...(sale && { sale }),
});

export const currentPrices = {
  where: { valid_until: null },
  orderBy: [{ currency: 'asc' as const }, { billing_interval: 'asc' as const }],
};

const key = (p: { currency: string; billing_interval: string }) => `${p.currency}/${p.billing_interval}`;
const suggested = (p: { suggested_minor?: number | bigint | null }) =>
  p.suggested_minor ? Number(p.suggested_minor) : null;
const summary = (p: {
  currency: string;
  billing_interval: string;
  model: string;
  amount_minor: number | bigint;
  suggested_minor?: number | bigint | null;
}) => ({
  currency: p.currency,
  billing_interval: p.billing_interval,
  model: p.model,
  amount_minor: Number(p.amount_minor),
  suggested_minor: suggested(p),
});

/**
 * Ersetzt die geltenden Preise. Ein Preis wird nie geändert: Der alte endet, ein neuer beginnt. So behalten laufende
 * Abos ihren Preis (V-7). Ergibt, ob sich etwas geändert hat.
 */
export async function setPrices(
  db: DbLike,
  creator: creators,
  auth: Auth,
  target: { type: 'tier' | 'product' | 'post' | 'course' | 'bundle' | 'pass'; id: string },
  wanted: PriceInput[],
): Promise<boolean> {
  if (new Set(wanted.map(key)).size !== wanted.length) {
    throw invalidField('prices', 'duplicate', 'Jede Währung hat je Zeitraum einen Preis');
  }
  const owner = {
    tier: { tier_id: target.id },
    product: { product_id: target.id },
    post: { post_id: target.id },
    course: { course_id: target.id },
    bundle: { bundle_id: target.id },
    pass: { pass_id: target.id },
  }[target.type];
  const current = await db.prices.findMany({ where: { ...owner, valid_until: null } });
  const same = (a: (typeof current)[number], b: PriceInput) =>
    key(a) === key(b) &&
    Number(a.amount_minor) === b.amount_minor &&
    a.model === b.model &&
    suggested(a) === suggested(b);
  const ended = current.filter((c) => !wanted.some((w) => same(c, w)));
  const added = wanted.filter((w) => !current.some((c) => same(c, w)));
  if (!ended.length && !added.length) return false;
  // Die Uhr der Datenbank zählt, denn sie hat auch valid_from gesetzt.
  for (const { id } of ended)
    await db.$executeRaw`update prices set valid_until = clock_timestamp() where id = ${id}::uuid`;
  await db.prices.createMany({
    data: added.map((price) => ({
      creator_id: creator.id,
      ...owner,
      currency: price.currency,
      billing_interval: price.billing_interval,
      model: price.model,
      amount_minor: price.amount_minor,
      suggested_minor: suggested(price),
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
  return true;
}
