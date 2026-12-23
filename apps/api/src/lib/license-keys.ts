import type { DbLike } from '@aera/db';
import type { Env } from '../env';
import { decrypt, encrypt, licenseHash } from './secrets';

const context = (productId: string) => `license:${productId}`;

/** Ergänzt den Vorrat. Schlüssel, die es bei diesem Produkt schon gibt, zählen als doppelt. */
export async function addLicenseKeys(
  db: DbLike,
  env: Env,
  product: { id: string; creator_id: string },
  keys: string[],
) {
  const { count } = await db.license_keys.createMany({
    data: [...new Set(keys)].map((value) => ({
      creator_id: product.creator_id,
      product_id: product.id,
      key_encrypted: encrypt(env, context(product.id), value, 'license'),
      key_hash: licenseHash(env, product.id, value),
    })),
    skipDuplicates: true,
  });
  return { added: count, duplicates: keys.length - count };
}

/** Freie und alle Schlüssel je Produkt. */
export async function licenseKeyCounts(db: DbLike, productIds: string[]) {
  const rows = productIds.length
    ? await db.license_keys.groupBy({
        by: ['product_id'],
        where: { product_id: { in: productIds } },
        _count: { _all: true, order_item_id: true },
      })
    : [];
  const counts = new Map(rows.map((row) => [row.product_id, row._count]));
  return (id: string) => {
    const { _all: total = 0, order_item_id: used = 0 } = counts.get(id) ?? {};
    return { left: total - used, used };
  };
}

/** Schlüssel zu Positionen einer Bestellung, im Klartext. Der Aufrufer prüft vorher, wem die Bestellung gehört. */
export async function licenseKeysOf(db: DbLike, env: Env, orderItemIds: string[]) {
  const rows = await db.license_keys.findMany({
    where: { order_item_id: { in: orderItemIds } },
    orderBy: [{ assigned_at: 'asc' }, { id: 'asc' }],
  });
  return new Map(
    rows.map((row) => [
      row.order_item_id!,
      decrypt(env, context(row.product_id), row.key_encrypted, 'license'),
    ]),
  );
}
