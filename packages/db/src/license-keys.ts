import type { DbLike } from './index';

/** Kauf und neuer Vorrat laufen je Produkt nacheinander, damit kein Kauf neben neuen Schlüsseln leer ausgeht. */
const lock = (tx: DbLike, productId: string) =>
  tx.$queryRaw`select id from products where id = ${productId}::uuid for no key update`;

/**
 * Vergibt einen freien Schlüssel an eine bezahlte Position (E-6). Bei einer Wiederholung bleibt es beim ersten.
 * Ergibt false, wenn der Vorrat leer ist. Dann folgt der Schlüssel mit `assignWaitingKeys`.
 */
export async function assignLicenseKey(db: DbLike, productId: string, orderItemId: string) {
  await lock(db, productId);
  await db.$executeRaw`
    update license_keys set order_item_id = ${orderItemId}::uuid, assigned_at = now()
    where id = (
      select id from license_keys where product_id = ${productId}::uuid and order_item_id is null
      order by created_at, id limit 1 for update skip locked
    ) and not exists (
      select 1 from license_keys where order_item_id = ${orderItemId}::uuid and product_id = ${productId}::uuid)`;
  return (await db.license_keys.count({ where: { order_item_id: orderItemId, product_id: productId } })) > 0;
}

/** Gibt neue Schlüssel zuerst denen, die schon bezahlt haben und noch warten. In der Transaktion aufrufen, die sie anlegt. */
export async function assignWaitingKeys(tx: DbLike, productId: string) {
  await lock(tx, productId);
  const waiting = await tx.$queryRaw<{ id: string }[]>`
    select i.id from order_items i join orders o on o.id = i.order_id
    where (i.product_id = ${productId}::uuid or ${productId}::uuid = any(i.bundle_product_ids))
      and not exists (select 1 from license_keys k where k.order_item_id = i.id and k.product_id = ${productId}::uuid)
      and exists (
        select 1 from entitlements e where e.source_type = 'order' and e.source_id = o.id
          and e.resource_type = 'product' and e.resource_id = ${productId}::uuid
          and e.revoked_at is null and (e.ends_at is null or e.ends_at > now()))
    order by o.paid_at, i.id`;
  for (const { id } of waiting) if (!(await assignLicenseKey(tx, productId, id))) break;
}
