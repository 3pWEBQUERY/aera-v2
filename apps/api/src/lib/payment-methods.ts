import { storedLocale } from '@aera/core/translation';
import type { DbLike, payment_methods } from '@aera/db';
import type { Currency } from '@aera/db/purchases';
import type { FastifyBaseLogger } from 'fastify';
import type { Redis } from 'ioredis';
import type { Billing } from './billing';

const DAY_SECONDS = 24 * 3600;

const look = (row: payment_methods) =>
  [row.type, row.wallet, row.brand, row.last4, row.exp_month, row.exp_year].join('/');

/** Stripe speichert dieselbe Karte bei jeder Mitgliedschaft neu. Für die Person ist es eine. */
export const sameMethod = (a: payment_methods, b: payment_methods) =>
  a.currency === b.currency && look(a) === look(b);

/** Gespeicherte Zahlungsarten, jede einmal; der Standard steht vorne. */
export async function savedMethods(
  db: DbLike,
  user_id: string,
  only: { currency?: Currency; types?: string[] } = {},
) {
  const rows = await db.payment_methods.findMany({
    where: {
      user_id,
      revoked_at: null,
      ...(only.currency && { currency: only.currency }),
      ...(only.types && { type: { in: only.types } }),
    },
    orderBy: [{ is_default: 'desc' }, { created_at: 'desc' }],
  });
  return rows.filter((row, i) => rows.findIndex((other) => sameMethod(other, row)) === i);
}

/** Kunde bei Stripe, je Person und Währung einer. */
export async function customerFor(
  db: DbLike,
  billing: Billing,
  user: { id: string; email: string | null; locale: string },
  currency: Currency,
) {
  const key = { user_id: user.id, currency };
  const known = await db.stripe_customers.findUnique({ where: { user_id_currency: key } });
  if (known) return known.stripe_customer_id;
  const id = await billing.createCustomer({
    userId: user.id,
    email: user.email!,
    currency,
    locale: storedLocale(user.locale),
  });
  await db.stripe_customers.createMany({
    data: { ...key, stripe_customer_id: id },
    skipDuplicates: true,
  });
  return id;
}

/** Meldet die Adresse einmal für Apple Pay und Google Pay an. Ohne sie bleiben die übrigen Zahlungsarten. */
export function registerWallets(redis: Redis, billing: Billing, log: FastifyBaseLogger, url: string) {
  const { hostname } = new URL(url);
  const key = `wallets:${hostname}`;
  redis
    .set(key, '1', 'EX', 90 * DAY_SECONDS, 'NX')
    .then((first) => (first ? billing.registerWallets(hostname) : undefined))
    .catch(async (err) => {
      log.warn({ err, hostname }, 'Apple Pay und Google Pay liessen sich nicht anmelden');
      await redis.expire(key, 3600);
    })
    .catch(() => undefined);
}
