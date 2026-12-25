import { opensAt, type Parcel, type Goods, type ShopConfig } from '@aera/core/shop';
import { Prisma, type Db, type DbLike } from './index';
import { inventory } from './shop';

export const paidMembership = (creator_id: string, user_id: string, tier_id: string) => ({
  creator_id,
  user_id,
  tier_id,
  status: 'active',
  current_period_end: { gt: new Date() },
  paused_at: null,
  OR: [{ trial_ends_at: null }, { trial_converted_at: { not: null } }],
  payments: { some: { status: 'succeeded', gross_minor: { gt: 0 } } },
});
const enabled = { not: Prisma.DbNull };
/** Der aktivierte Vorteil ist in der Mitgliedschaft enthalten. Es gibt keinen weiteren Zahlungsauftrag. */
export async function issueBox(tx: DbLike, creator_id: string, user_id: string, product_id: string) {
  await tx.$queryRaw`select id from creators where id=${creator_id}::uuid for update`;
  await tx.$queryRaw`select user_id from shop_boxes where user_id=${user_id}::uuid and product_id=${product_id}::uuid for update`;
  const where = { user_id_product_id: { user_id, product_id } };
  const b = await tx.shop_boxes.findUnique({ where });
  if (!b?.destination || b.next_at > new Date()) return false;
  const address = b.destination as Parcel['address'];
  const p = await tx.products.findFirst({
    where: {
      id: product_id,
      creator_id,
      status: 'published',
      deleted_at: null,
      creators: {
        status: 'published',
        deleted_at: null,
        creator_features: { some: { feature: 'shop', enabled: true } },
      },
    },
    include: {
      creators: { select: { default_currency: true, shop_settings: true } },
      prices: { where: { valid_until: null } },
    },
  });
  const g = p?.goods as Goods | null;
  const v = g?.variants.find((v) => v.id === b.variant);
  const cfg = p?.creators.shop_settings?.settings as ShopConfig | undefined;
  const r = cfg?.rates.find(
    (r) => !r.pickup && !r.express && r.id === b.rate && r.countries.includes(address.country),
  );
  const price = p?.prices.find((row) => row.currency === p.creators.default_currency);
  if (
    !p ||
    !g ||
    !price ||
    !cfg ||
    !v ||
    !r ||
    g.box_tier !== b.tier_id ||
    g.options.length ||
    !(await tx.subscriptions.count({
      where: {
        id: b.subscription_id,
        ...paidMembership(creator_id, user_id, b.tier_id),
        users: { status: 'active', deleted_at: null },
      },
    }))
  ) {
    await tx.shop_boxes.update({ where, data: { destination: Prisma.DbNull } });
    return false;
  }
  if (opensAt(g, true) || !(await inventory(tx, [p]))(p.id, v)) {
    await tx.shop_boxes.update({ where, data: { next_at: new Date(Date.now() + 86400000) } });
    return false;
  }
  const amount = v.price ?? Number(price.amount_minor);
  const details: Parcel = {
    address,
    rate: r.name,
    delivery: r.days,
    pickup: false,
    postage: 0,
    subtotal: 0,
    discount: amount,
    included: true,
    billing: null,
    note: '',
    returns: cfg.returns,
    lines: [
      {
        product: product_id,
        name: p.name,
        variant: v.id,
        label: v.name,
        qty: 1,
        unit: 0,
        amount: 0,
        grams: g.grams,
        sku: v.sku,
        warehouse: v.warehouse,
        days: g.days,
        made: g.mode === 'made',
        printful: v.printful,
        answers: [],
      },
    ],
  };
  const order = await tx.orders.create({
    data: {
      creator_id,
      user_id,
      currency: price.currency,
      total_minor: 0,
      discount_minor: amount,
      status: 'paid',
      paid_at: new Date(),
      order_items: { create: { kind: 'product', product_id, amount_minor: amount } },
    },
  });
  await tx.shipments.create({
    data: {
      creator_id,
      order_id: order.id,
      details,
      postage: 0,
      shop_lines: { create: { product_id, variant: v.id, quantity: 1 } },
      shop_mail: { create: [{ event: 'new' }, { event: 'seller' }] },
    },
  });
  await tx.$executeRaw`update shop_boxes set next_at=now()+interval '1 month' where user_id=${user_id}::uuid and product_id=${product_id}::uuid`;
  return true;
}
export async function dueBoxes(db: Db) {
  const due = await db.shop_boxes.findMany({
    where: { destination: enabled, next_at: { lte: new Date() } },
    orderBy: { next_at: 'asc' },
    take: 25,
    include: { products: { select: { creator_id: true } } },
  });
  for (const b of due)
    await db.$transaction((tx) => issueBox(tx, b.products.creator_id, b.user_id, b.product_id));
}
