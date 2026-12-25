import { z } from 'zod';
import { PRICE_MAX, PRICE_MIN } from './onboarding';

const label = z.string().trim().min(1).max(80);
const money = z.int().min(0).max(PRICE_MAX);
const positive = money.min(PRICE_MIN);
const country = z.string().regex(/^[A-Z]{2}$/);
const unique = (items: { id: string }[]) => new Set(items.map((x) => x.id)).size === items.length;
export const physical = (kind: string) => kind === 'physical' || kind === 'custom';
export const address = z.strictObject({
  name: label,
  street: z.string().trim().min(2).max(160),
  zip: z.string().trim().min(2).max(16),
  city: label,
  country,
});
export const shippingRate = z.strictObject({
  id: z.uuid(),
  name: label,
  countries: z.array(country).min(1).max(100),
  days: label,
  price: money,
  free_from: positive.nullable(),
  per_kg: money,
  pickup: z.boolean(),
  express: z.boolean(),
});
export const shopConfig = z
  .strictObject({
    rates: z.array(shippingRate).max(24).refine(unique),
    origin: address.nullable(),
    returns: z.string().trim().max(400),
    member_free: z.boolean(),
    pickup_info: z.string().trim().max(300),
  })
  .refine((c) => !c.rates.some((r) => r.pickup) || !!c.pickup_info);
export type ShopConfig = z.infer<typeof shopConfig>;
export const emptyShop: ShopConfig = {
  rates: [],
  origin: null,
  returns: '',
  member_free: false,
  pickup_info: '',
};
const variant = z.strictObject({
  id: z.uuid(),
  name: label,
  sku: z.string().trim().max(60),
  warehouse: z.string().trim().max(60),
  capacity: z.int().min(0).max(100000),
  price: positive.nullable(),
  image: z.uuid().nullable(),
});
const option = z
  .strictObject({
    id: z.uuid(),
    label,
    kind: z.enum(['text', 'choice', 'check', 'image']),
    choices: z.array(label).max(30),
    required: z.boolean(),
    extra: money,
  })
  .refine((o) => o.kind !== 'choice' || o.choices.length > 0, { path: ['choices'] });
export const goodsSchema = z
  .strictObject({
    materials: z.string().trim().max(800),
    care: z.string().trim().max(800),
    dimensions: z.string().trim().max(120),
    grams: z.int().min(1).max(100000),
    days: z.int().min(0).max(365),
    gallery: z.array(z.uuid()).max(8),
    video: z.string().regex(/^(|[\w-]{11})$/),
    variants: z.array(variant).min(1).max(80).refine(unique),
    options: z.array(option).max(12).refine(unique),
    mode: z.enum(['stock', 'unique', 'preorder', 'made']),
    release: z.iso.datetime().nullable(),
    box_tier: z.uuid().nullable().optional(),
    members_only: z.boolean(),
    early_hours: z.int().min(0).max(720),
    discount: z.int().min(0).max(90),
    sale: positive.nullable(),
    collection: z.string().trim().max(60),
    posts: z.array(z.uuid()).max(50),
  })
  .refine((g) => g.mode !== 'unique' || g.variants.length === 1, { path: ['mode'] })
  .refine((g) => g.mode !== 'unique' || (g.variants[0]?.capacity ?? 0) <= 1, {
    path: ['variants', 0, 'capacity'],
  })
  .refine((g) => !g.box_tier || (g.mode !== 'unique' && !g.options.length), { path: ['box_tier'] });
export type Goods = z.infer<typeof goodsSchema>;
export type PublicGoods = Omit<Goods, 'variants' | 'posts'> & {
  box_name?: string;
  variants: (Pick<Goods['variants'][number], 'name' | 'id' | 'image' | 'price'> & { left: number })[];
  member: boolean;
  opens: string | null;
  rates: ShopConfig['rates'];
  pickup_info: string;
  member_free: boolean;
};
export const cartItem = z.strictObject({
  product: z.uuid(),
  variant: z.uuid().nullable(),
  qty: z.int().min(1).max(99),
  answers: z.record(z.uuid(), z.string().max(110000)).refine((v) => Object.keys(v).length <= 12),
});
export type CartItem = z.infer<typeof cartItem>;
export const cartInput = z.strictObject({
  kind: z.literal('cart'),
  lines: z.array(cartItem).min(1).max(30),
  rate: z.uuid(),
  address,
  billing: address.nullable(),
  note: z.string().trim().max(500),
  expected: money.optional(),
});
export type CartInput = z.infer<typeof cartInput>;
export type ParcelLine = {
  product: string;
  name: string;
  variant: string | null;
  qty: number;
  amount: number;
  unit: number;
  sku: string;
  label: string;
  warehouse: string;
  grams: number;
  days: number;
  made: boolean;
  answers: { label: string; value: string; image: boolean }[];
};
export type Parcel = {
  lines: ParcelLine[];
  rate: string;
  delivery: string;
  pickup: boolean;
  address: z.infer<typeof address>;
  billing: z.infer<typeof address> | null;
  note: string;
  subtotal: number;
  postage: number;
  discount: number;
  included?: boolean;
  returns: string;
};
export const statuses = [
  'new',
  'making',
  'ready',
  'sent',
  'done',
  'return_requested',
  'return_approved',
  'returned',
  'review',
] as const;
export type Stage = (typeof statuses)[number];
export const transitions: Record<Stage, Stage[]> = {
  new: ['making', 'ready', 'sent'],
  making: ['ready', 'sent'],
  ready: ['sent', 'done'],
  sent: ['done'],
  done: [],
  return_requested: ['return_approved', 'done'],
  return_approved: ['returned'],
  returned: [],
  review: ['making', 'ready'],
};
export type Shipment = {
  id: string;
  status: Stage;
  currency: string;
  total: number;
  created: string;
  details: Parcel;
  tracking: string | null;
  tracking_url: string | null;
  return_note: string | null;
  payment: string | null;
  payment_status: string;
  creator: string;
  handle: string;
  email?: string;
  label_url?: string | null;
  fulfillment?: string | null;
};
export const postage = (r: ShopConfig['rates'][number], grams: number, total: number, free: boolean) =>
  r.pickup || free || (r.free_from !== null && total >= r.free_from)
    ? 0
    : r.price + Math.ceil(grams / 1000) * r.per_kg;
export function opensAt(goods: Goods, member: boolean) {
  if (!goods.release) return null;
  const time = Date.parse(goods.release) - (member ? goods.early_hours * 3600000 : 0);
  return time > Date.now() ? new Date(time).toISOString() : null;
}
export const unitPrice = (
  base: number,
  variantPrice: number | null,
  sale: number | null,
  discount: number,
  extra: number,
) =>
  Math.max(
    PRICE_MIN,
    Math.round(((Math.min(variantPrice ?? base, sale ?? Infinity) + extra) * (100 - discount)) / 100),
  );
