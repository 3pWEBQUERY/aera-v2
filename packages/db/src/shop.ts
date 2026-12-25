import { physical, type Goods } from '@aera/core/shop';
import type { DbLike, products } from './index';
/** Ein beendeter Checkout gibt die Reservierung frei. Bei Massanfertigungen zählt nur die offene Arbeit. */
export async function inventory(db: DbLike, products: products[]) {
  const ids = products.filter((p) => physical(p.kind)).map((p) => p.id);
  const used = new Map<string, number>();
  if (ids.length) {
    const rows = await db.$queryRaw<{ product_id: string; variant: string; n: bigint }[]>`
    select l.product_id,l.variant,sum(l.quantity) n from shop_lines l
    join orders o on o.id=l.order_id join shipments s on s.order_id=o.id join products p on p.id=l.product_id
    where l.product_id=any(${ids}::uuid[]) and (
       (o.status in ('paid','partially_refunded','disputed') and s.status<>'returned' and (p.kind<>'custom' or s.status in ('new','making','review')))
       or (o.status='refunded' and p.kind<>'custom' and s.status in ('sent','done','return_requested','return_approved')) or (o.status='pending' and (o.stripe_checkout_session_id is not null or o.created_at>now()-interval '10 minutes'))
    ) group by l.product_id,l.variant`;
    for (const row of rows) used.set(row.product_id + row.variant, Number(row.n));
  }
  return (productId: string, v: Goods['variants'][number]) =>
    Math.max(0, v.capacity - (used.get(productId + v.id) ?? 0));
}
