import { z } from 'zod';
import type { Parcel } from '@aera/core/shop';
import { requireCreator } from '../plugins/sessions';
import { notFound, Problem } from '../lib/problem';
import { settings, shopPlan, denied, unavailable } from '../lib/shop';
import type { App } from '../plugins/validation';

const connection = z.object({
  shippo: z.string().optional(),
  printful: z.string().optional(),
  shopify: z
    .string()
    .regex(/^[a-z0-9-]+\.myshopify\.com$/)
    .optional(),
  shopify_token: z.string().optional(),
});
export function connections(id: string): z.infer<typeof connection> {
  try {
    return connection.parse(JSON.parse(process.env.SHOP_CONNECTIONS ?? '{}')[id]);
  } catch {
    return {};
  }
}
const failed = () =>
  new Problem(
    502,
    'provider_failed',
    'Anbieter prüfen. Vor einem erneuten Versuch den Auftrag beim Anbieter kontrollieren.',
  );
async function remote<T>(url: string, auth: Record<string, string>, payload: unknown, result: z.ZodType<T>) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    if (!response.ok) throw failed();
    return result.parse(await response.json());
  } catch {
    throw failed();
  }
}
const size = z.number().positive().max(300);
const params = z.object({ orderId: z.uuid() });
const config = { access: 'user', perMinute: 12 } as const;
const https = z.url({ protocol: /^https$/ });
const ship = (a: Parcel['address']) => ({
  name: a.name,
  street1: a.street,
  zip: a.zip,
  city: a.city,
  country: a.country,
});
export function providerRoutes(app: App) {
  const { db, redis } = app.ctx;
  async function order(creator_id: string, order_id: string) {
    const row = await db.shipments.findFirst({
      where: { creator_id, order_id, orders: { status: { in: ['paid', 'partially_refunded'] } } },
    });
    if (!row) throw notFound();
    const parcel = row.details as Parcel;
    if (parcel.pickup || !['new', 'making', 'ready'].includes(row.status) || row.label_url || row.fulfillment)
      throw unavailable();
    return { row, parcel };
  }
  app.get('/shop/import', { config }, async (req) => {
    const { creatorId } = requireCreator(req),
      keys = connections(creatorId);
    if (!(await shopPlan(db, creatorId)).external || !keys.shopify || !keys.shopify_token) throw denied();
    const product = z.object({
      title: z.string(),
      sku: z.string().nullable(),
      price: z.string(),
      inventoryQuantity: z.number().nullable(),
      product: z.object({ title: z.string() }),
    });
    const { data } = await remote(
      'https://' + keys.shopify + '/admin/api/2026-10/graphql.json',
      { 'X-Shopify-Access-Token': keys.shopify_token },
      {
        query:
          '{ shop { currencyCode } productVariants(first:100){ nodes { title sku price inventoryQuantity product { title } } } }',
      },
      z.object({
        data: z.object({
          shop: z.object({ currencyCode: z.string() }),
          productVariants: z.object({ nodes: z.array(product) }),
        }),
      }),
    );
    return { currency: data.shop.currencyCode, items: data.productVariants.nodes };
  });
  app.post(
    '/shop/orders/:orderId/rates',
    {
      config,
      schema: {
        params,
        body: z.strictObject({
          length: size,
          width: size,
          height: size,
          weight: z.int().positive().max(100000),
        }),
      },
    },
    async (req) => {
      const { creatorId } = requireCreator(req),
        { orderId } = req.params;
      const { parcel } = await order(creatorId, orderId);
      const { origin } = await settings(db, creatorId),
        { shippo } = connections(creatorId);
      if (!(await shopPlan(db, creatorId)).labels || !shippo) throw denied();
      if (!origin || origin.country !== parcel.address.country) throw unavailable();
      const { rates } = await remote(
        'https://api.goshippo.com/shipments/',
        { Authorization: 'ShippoToken ' + shippo },
        {
          address_from: ship(origin),
          address_to: ship(parcel.address),
          parcels: [{ ...req.body, mass_unit: 'g', distance_unit: 'cm' }],
          async: false,
        },
        z.object({
          rates: z.array(
            z.object({
              object_id: z.string(),
              amount: z.string(),
              currency: z.string(),
              provider: z.string(),
              servicelevel: z.object({ name: z.string() }),
            }),
          ),
        }),
      );
      await redis.set(
        'shop-rates:' + creatorId + ':' + orderId,
        JSON.stringify(rates.map((r) => r.object_id)),
        'EX',
        600,
      );
      return { rates };
    },
  );
  app.post(
    '/shop/orders/:orderId/fulfill',
    {
      config,
      schema: {
        params,
        body: z.strictObject({ rate: z.string().min(1).max(100).nullable(), confirm: z.literal(true) }),
      },
    },
    async (req) => {
      const { creatorId: creator_id } = requireCreator(req),
        { orderId: order_id } = req.params;
      const { row, parcel } = await order(creator_id, order_id);
      const { printful, shippo } = connections(creator_id);
      const { rate } = req.body;
      const items = parcel.lines.filter((l) => l.variant);
      if (rate) {
        if (!shippo || !(await shopPlan(db, creator_id)).labels) throw denied();
        const rates = JSON.parse(
          (await redis.get('shop-rates:' + creator_id + ':' + order_id)) ?? '[]',
        ) as string[];
        if (!rates.includes(rate)) throw unavailable();
      } else if (!printful || items.some((l) => !l.printful)) throw unavailable();
      // Ein Timeout kann nach einem erfolgreichen Kauf eintreten. Nie automatisch doppelt kaufen.
      const claim = await db.shipments.updateMany({
        where: {
          creator_id,
          order_id,
          status: row.status,
          label_url: null,
          fulfillment: null,
          orders: { status: { in: ['paid', 'partially_refunded'] } },
        },
        data: { fulfillment: 'pending' },
      });
      if (!claim.count) throw unavailable();
      if (rate) {
        const result = await remote(
          'https://api.goshippo.com/transactions/',
          { Authorization: 'ShippoToken ' + shippo },
          { rate, label_file_type: 'PDF', async: false },
          z.object({
            status: z.literal('SUCCESS'),
            label_url: https,
            tracking_number: z.string().nullish(),
            tracking_url_provider: https.nullish(),
          }),
        );
        await db.shipments.update({
          where: { order_id },
          data: {
            label_url: result.label_url,
            tracking: result.tracking_number,
            tracking_url: result.tracking_url_provider,
            fulfillment: 'Shippo',
          },
        });
      } else {
        const a = parcel.address;
        const { result } = await remote(
          'https://api.printful.com/orders',
          { Authorization: 'Bearer ' + printful },
          {
            external_id: order_id,
            recipient: {
              name: a.name,
              address1: a.street,
              city: a.city,
              zip: a.zip,
              country_code: a.country,
            },
            items: items.map((l) => ({ sync_variant_id: Number(l.printful), quantity: l.qty })),
          },
          z.object({ result: z.object({ id: z.number() }) }),
        );
        await db.shipments.update({ where: { order_id }, data: { fulfillment: 'Printful #' + result.id } });
      }
      return { ok: true };
    },
  );
}
