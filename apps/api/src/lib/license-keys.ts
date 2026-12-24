import type { DbLike } from '@aera/db';
import { assignWaitingKeys } from '@aera/db/license-keys';
import type { Env } from '../env';
import { decrypt, encrypt, licenseHash } from './secrets';

const context = (productId: string) => `license:${productId}`;

/** Ergänzt den Vorrat und beliefert wartende Käufe. Schlüssel, die es bei diesem Produkt schon gibt, zählen als doppelt. */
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
  if (count) await assignWaitingKeys(db, product.id);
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

/**
 * Eigene Schlüssel im Klartext, je Position einer Bestellung. Es zählen nur Käufe, deren Zugriff noch gilt: Nach einer
 * Erstattung verschwinden sie.
 */
export async function licenseKeysOf(db: DbLike, env: Env, userId: string, productIds: string[]) {
  if (!productIds.length) return new Map<string, string>();
  const items = await db.$queryRaw<{ id: string }[]>`
    select k.id from license_keys k join order_items i on i.id = k.order_item_id join orders o on o.id = i.order_id
    where k.product_id = any(${productIds}::uuid[]) and o.user_id = ${userId}::uuid and exists (
      select 1 from entitlements e where e.source_type = 'order' and e.source_id = o.id
        and e.user_id = o.user_id and e.resource_type = 'product' and e.resource_id = k.product_id
        and e.revoked_at is null and (e.ends_at is null or e.ends_at > now()))`;
  const rows = await db.license_keys.findMany({
    where: { id: { in: items.map((item) => item.id) } },
    orderBy: [{ assigned_at: 'asc' }, { id: 'asc' }],
  });
  return new Map(
    rows.map((row) => [
      row.order_item_id!,
      decrypt(env, context(row.product_id), row.key_encrypted, 'license'),
    ]),
  );
}
