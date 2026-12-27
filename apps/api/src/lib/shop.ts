import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { reduced } from '@aera/core/promo';
import {
  emptyShop,
  shopConfig,
  opensAt,
  physical,
  unitPrice,
  postage,
  type Goods,
  type PublicGoods,
  type CartInput,
  type Parcel,
  type ShopConfig,
} from '@aera/core/shop';
import { currentPlan } from '@aera/db/plans';
import type { DbLike, products } from '@aera/db';
import { memberTiers } from './post-rules';
import { invalidField, Problem } from './problem';

export const settings = async (db: DbLike, creator_id: string) =>
  ((await db.shop_settings.findUnique({ where: { creator_id } }))?.settings as ShopConfig | undefined) ??
  emptyShop;
export async function shippingReady(db: DbLike, creatorId: string) {
  const config = shopConfig.safeParse(await settings(db, creatorId));
  return config.success && config.data.rates.length > 0;
}

export async function requireShipping(db: DbLike, creatorId: string) {
  if (!(await shippingReady(db, creatorId)))
    throw invalidField('shipping', 'required', 'Speichere zuerst ein Versandprofil oder eine Abholung.');
}

export async function shopPlan(db: DbLike, creator_id: string) {
  const plan = (await currentPlan(db, creator_id))?.plan_code ?? 'standard';
  return {
    variantSales: plan !== 'standard',
    warehouses: ['premium', 'business'].includes(plan),
  };
}
export const denied = () => new Problem(403, 'plan_required', 'Diese Funktion ist im Tarif nicht enthalten');
export const unavailable = () => new Problem(409, 'not_for_sale', 'Dieses Angebot ist nicht verfügbar');
export const out = () => new Problem(409, 'product_sold_out', 'Nicht genügend Stücke verfügbar');
export async function checkGoods(db: DbLike, product: products) {
  if (!physical(product.kind)) return;
  const g = product.goods as Goods;
  if (!g || (product.kind === 'custom') !== (g.mode === 'made'))
    throw invalidField('goods', 'required', 'Angaben zur Ware fehlen');
  const pictures = [...new Set([...g.gallery, ...g.variants.flatMap((v) => (v.image ? [v.image] : []))])];
  const creator_id = product.creator_id;
  if (pictures.length) {
    const ready = await db.media_assets.findMany({
      where: {
        id: { in: pictures },
        creator_id,
        kind: 'image',
        purpose: 'public_image',
        status: 'ready',
        deleted_at: null,
      },
      select: { id: true },
    });
    const ids = new Set(ready.map((image) => image.id));
    const missing = g.gallery.findIndex((id) => !ids.has(id));
    if (missing >= 0) throw invalidField(`goods.gallery.${missing}`, 'not_found', 'Bild fehlt');
    const variant = g.variants.findIndex((v) => v.image && !ids.has(v.image));
    if (variant >= 0)
      throw invalidField(`goods.variants.${variant}.image`, 'not_found', 'Variantenbild fehlt');
  }
  if (
    g.posts.length &&
    (await db.posts.count({ where: { id: { in: g.posts }, creator_id, deleted_at: null } })) !==
      g.posts.length
  )
    throw invalidField('posts', 'not_found', 'Beitrag fehlt');
  if (
    g.box_tier &&
    (g.mode === 'unique' ||
      g.options.length ||
      !(await db.tiers.count({ where: { id: g.box_tier, creator_id, status: 'published' } })))
  )
    throw invalidField(
      'goods.box_tier',
      'invalid',
      'Für Monatspakete eine aktive Stufe und ein Produkt ohne Personalisierung wählen',
    );
  if (new Set(g.variants.map((v) => v.warehouse)).size > 1 && !(await shopPlan(db, creator_id)).warehouses)
    throw denied();
}

import { inventory } from '@aera/db/shop';
export { inventory };
/** A timed live price is applied both in the storefront and when repricing a basket.
 * Keep a lower existing sale price and the separate membership benefit. */
async function livePrice(db: DbLike, creator_id: string) {
  const now = new Date();
  const live = await db.creator_episodes.findFirst({
    where: { creator_id, ended_at: null, active_until: { gt: now }, sale_id: { not: null } },
    select: { promo_codes: true },
  });
  const sale = live?.promo_codes;
  return (product: string, base: number, variant: number | null) =>
    sale?.product_id === product && !sale.archived_at && sale.ends_at && sale.ends_at > now
      ? reduced(variant ?? base, sale.percent_off / 100, PRICE_MIN)
      : variant;
}

export async function goodsViews(db: DbLike, rows: import('./products').ProductRow[], viewer: string | null) {
  const first = rows.find((p) => physical(p.kind));
  const views = new Map<string, PublicGoods>();
  if (!first) return views;
  const [config, tiers, left, live] = await Promise.all([
    settings(db, first.creator_id),
    memberTiers(db, first.creator_id, viewer),
    inventory(db, rows),
    livePrice(db, first.creator_id),
  ]);
  const boxes = rows.flatMap((p) => (p.goods as Goods | null)?.box_tier ?? []);
  const names = boxes.length
    ? await db.tiers.findMany({
        where: { creator_id: first.creator_id, id: { in: boxes }, status: 'published' },
        select: { id: true, name: true },
      })
    : [];
  const member = tiers.length > 0;
  for (const p of rows) {
    if (!p.goods || p.creator_id !== first.creator_id) continue;
    const { variants, posts, ...common } = p.goods as Goods;
    void posts;
    views.set(p.id, {
      ...common,
      box_name: names.find((n) => n.id === common.box_tier)?.name,
      member,
      opens: opensAt(p.goods as Goods, member),
      rates: config.rates,
      pickup_info: config.pickup_info,
      member_free: config.member_free,
      variants: variants.map((v) => ({
        id: v.id,
        name: v.name,
        price: live(p.id, Number(p.prices[0]?.amount_minor ?? 0), v.price),
        image: v.image,
        left: left(p.id, v),
      })),
    });
  }
  return views;
}
export async function priceCart(
  db: DbLike,
  creator_id: string,
  currency: string,
  cart: CartInput,
  userId?: string,
): Promise<Parcel> {
  const ids = [...new Set(cart.lines.map((l) => l.product))];
  const [rows, config, tiers, live] = await Promise.all([
    db.products.findMany({
      where: { id: { in: ids }, creator_id, status: 'published', deleted_at: null },
      include: { prices: { where: { currency, valid_until: null } } },
    }),
    settings(db, creator_id),
    memberTiers(db, creator_id, userId),
    livePrice(db, creator_id),
  ]);
  const member = tiers.length > 0;
  const rate = config.rates.find((r) => r.id === cart.rate && r.countries.includes(cart.address.country));
  if (!rate) throw invalidField('address', 'unavailable', 'Kein Versand an diese Adresse');
  if (rows.length !== ids.length || !rows.some((p) => physical(p.kind))) throw unavailable();
  const left = await inventory(db, rows);
  const quantities = new Map<string, number>();
  let grams = 0,
    discount = 0;
  const lines = cart.lines.map((input) => {
    const p = rows.find((p) => p.id === input.product)!;
    const price = p.prices[0];
    if (!price || price.model !== 'fixed') throw unavailable();
    const base = Number(price.amount_minor);
    const { qty, variant, answers } = input;
    const common = { product: p.id, name: p.name, qty, variant };
    if (!physical(p.kind)) {
      if (
        variant ||
        qty !== 1 ||
        Object.keys(answers).length ||
        quantities.has(p.id) ||
        p.kind === 'license_key'
      )
        throw unavailable();
      quantities.set(p.id, 1);
      return {
        ...common,
        unit: base,
        amount: base,
        sku: '',
        label: '',
        warehouse: '',
        grams: 0,
        days: 0,
        made: false,
        answers: [],
      };
    }
    const g = p.goods as Goods;
    if ((g.members_only && !member) || opensAt(g, member)) throw unavailable();
    const v = g.variants.find((v) => v.id === variant);
    if (!v) throw unavailable();
    const key = p.id + variant;
    const total = (quantities.get(key) ?? 0) + qty;
    if (total > left(p.id, v)) throw out();
    quantities.set(key, total);
    grams += qty * g.grams;
    let extras = 0;
    if (Object.keys(answers).some((id) => !g.options.some((o) => o.id === id))) throw unavailable();
    const choices = g.options.flatMap((o) => {
      const value = answers[o.id]?.trim() ?? '';
      if (!value && !o.required) return [];
      if (
        !value ||
        (o.kind === 'choice' && !o.choices.includes(value)) ||
        (o.kind === 'check' && value !== 'yes') ||
        (o.kind === 'text' && value.length > 500) ||
        (o.kind === 'image' && !/^data:image\/jpeg;base64,\/9j\/[0-9A-Za-z+/]+=*$/.test(value))
      )
        throw invalidField('answers', 'invalid', 'Personalisierung prüfen');
      extras += o.extra;
      return [{ label: o.label, value, image: o.kind === 'image' }];
    });
    const variantPrice = live(p.id, base, v.price);
    const unit = unitPrice(base, variantPrice, g.sale, member ? g.discount : 0, extras);
    discount += qty * (unitPrice(base, variantPrice, g.sale, 0, extras) - unit);
    return {
      ...common,
      unit,
      amount: unit * qty,
      sku: v.sku,
      label: v.name,
      warehouse: v.warehouse,
      grams: g.grams,
      days: g.days,
      made: g.mode === 'made',
      answers: choices,
    };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  const cost = postage(rate, grams, subtotal, member && config.member_free);
  if (subtotal + cost > PRICE_MAX) throw invalidField('amount_minor', 'too_large', 'Betrag zu gross');
  return {
    lines,
    rate: rate.name,
    delivery: rate.pickup ? config.pickup_info : rate.days,
    pickup: rate.pickup,
    address: cart.address,
    billing: cart.billing,
    note: cart.note,
    subtotal,
    postage: cost,
    discount,
    returns: config.returns,
  };
}
