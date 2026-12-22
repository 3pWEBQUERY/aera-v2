import type { DbLike } from './index';

/**
 * Vergibt einen freien Schlüssel an eine bezahlte Position (E-6). Bei einer Wiederholung bleibt es beim ersten.
 * Ergibt false, wenn der Vorrat leer ist.
 */
export async function assignLicenseKey(db: DbLike, productId: string, orderItemId: string) {
  await db.$executeRaw`
    update license_keys set order_item_id = ${orderItemId}::uuid, assigned_at = now()
    where id = (
      select id from license_keys where product_id = ${productId}::uuid and order_item_id is null
      order by created_at, id limit 1 for update skip locked
    ) and not exists (select 1 from license_keys where order_item_id = ${orderItemId}::uuid)`;
  return (await db.license_keys.count({ where: { order_item_id: orderItemId } })) > 0;
}
