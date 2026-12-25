import { z } from 'zod';
import {
  address,
  shopConfig,
  statuses,
  transitions,
  type Parcel,
  type Stage,
  type Goods,
  type Shipment,
} from '@aera/core/shop';
import { Prisma } from '@aera/db';
import { paidMembership, issueBox } from '@aera/db/boxes';
import { requireAuth, requireCreator } from '../plugins/sessions';
import { editing } from '../lib/creators';
import { notFound } from '../lib/problem';
import { settings, shippingReady, shopPlan, unavailable } from '../lib/shop';
import type { App } from '../plugins/validation';

const user = { access: 'user' } as const,
  buyer = { ...user, guests: true };
const params = z.object({ orderId: z.uuid() });
const update = z.strictObject({
  status: z.enum(statuses),
  tracking: z.string().trim().max(100).nullable(),
  tracking_url: z
    .url({ protocol: /^https$/ })
    .max(800)
    .nullable(),
});
const querystring = z.object({ before: z.uuid().optional() });
export async function shopRoutes(app: App) {
  const { db } = app.ctx;
  app.get('/me/boxes', { config: buyer }, async (req) => {
    const rows = await db.shop_boxes.findMany({
      where: { user_id: requireAuth(req).userId, destination: { not: Prisma.DbNull } },
      include: { products: { select: { name: true, creators: { select: { name: true } } } } },
    });
    return {
      items: rows.map((b) => ({
        id: b.product_id,
        name: b.products.name,
        creator: b.products.creators.name,
        next: b.next_at,
      })),
    };
  });
  app.delete(
    '/me/boxes/:productId',
    { config: buyer, schema: { params: z.object({ productId: z.uuid() }) } },
    async (req) => {
      const where = {
        user_id: requireAuth(req).userId,
        product_id: req.params.productId,
        destination: { not: Prisma.DbNull },
      };
      if (!(await db.shop_boxes.updateMany({ where, data: { destination: Prisma.DbNull } })).count)
        throw notFound();
      return { ok: true };
    },
  );
  app.put(
    '/me/boxes',
    {
      config: { ...user, fromPages: true, perMinute: 10 },
      schema: {
        body: z.strictObject({
          product_id: z.uuid(),
          tier_id: z.uuid(),
          variant: z.uuid(),
          rate: z.uuid(),
          destination: address,
          confirm: z.literal(true),
        }),
      },
    },
    async (req) =>
      db.$transaction(async (tx) => {
        const user_id = requireAuth(req).userId;
        const { product_id, tier_id, variant, rate, destination } = req.body;
        const p = await tx.products.findFirst({
          where: { id: product_id, status: 'published', deleted_at: null },
        });
        if (!p || !p.goods || (p.goods as Goods).box_tier !== tier_id) throw notFound();
        await tx.$queryRaw`select id from creators where id=${p.creator_id}::uuid for update`;
        const membership = await tx.subscriptions.findFirst({
          where: paidMembership(p.creator_id, user_id, tier_id),
        });
        if (!membership) throw unavailable();
        const data = { subscription_id: membership.id, tier_id, variant, rate, destination };
        const current = await tx.shop_boxes.upsert({
          where: { user_id_product_id: { user_id, product_id } },
          create: { ...data, user_id, product_id },
          update: data,
        });
        if (current.next_at <= new Date() && !(await issueBox(tx, p.creator_id, user_id, product_id)))
          throw unavailable();
        return { ok: true };
      }),
  );
  app.get(
    '/shop/settings',
    { config: user, schema: { querystring: z.object({ view: z.literal('product').optional() }) } },
    async (req) => {
      const { creatorId: creator_id } = requireCreator(req);
      const plan = await shopPlan(db, creator_id);
      // Der Produkteditor braucht weder die Absenderadresse noch die Verkaufsstatistik.
      if (req.query.view === 'product')
        return { ready: await shippingReady(db, creator_id), warehouses: plan.warehouses };
      const sold = plan.variantSales
        ? await db.shop_lines.groupBy({
            by: ['product_id', 'variant'],
            where: {
              shipments: {
                creator_id,
                status: { not: 'returned' },
                orders: { status: { in: ['paid', 'partially_refunded'] } },
              },
            },
            _sum: { quantity: true },
          })
        : [];
      return {
        config: await settings(db, creator_id),
        plan,
        sold: sold.map((l) => ({ product: l.product_id, variant: l.variant, qty: l._sum.quantity ?? 0 })),
      };
    },
  );
  app.put('/shop/settings', { config: user, schema: { body: shopConfig } }, async (req) =>
    editing(req, async (tx, c) => {
      await tx.shop_settings.upsert({
        where: { creator_id: c.id },
        create: { creator_id: c.id, settings: req.body },
        update: { settings: req.body },
      });
      return { ok: true };
    }),
  );
  async function orders(scope: { creator_id: string } | { user_id: string }, before?: string) {
    const seller = 'creator_id' in scope;
    const rows = await db.shipments.findMany({
      where: {
        order_id: before ? { lt: before } : undefined,
        orders: { ...scope, status: { in: ['paid', 'partially_refunded', 'refunded', 'disputed'] } },
      },
      include: {
        orders: {
          include: {
            users: { select: { email: true } },
            creators: { select: { name: true, handle: true } },
            payments: { select: { id: true, status: true } },
          },
        },
      },
      orderBy: { order_id: 'desc' },
      take: 21,
    });
    const items: Shipment[] = rows.slice(0, 20).map((s) => {
      const o = s.orders,
        details = s.details as Parcel;
      // Aus gespeicherten Bestellpositionen nur die aktuellen Felder ausgeben.
      details.lines = details.lines.map((l) => ({
        product: l.product,
        name: l.name,
        variant: l.variant,
        qty: l.qty,
        amount: l.amount,
        unit: l.unit,
        sku: seller ? l.sku : '',
        label: l.label,
        warehouse: seller ? l.warehouse : '',
        grams: l.grams,
        days: l.days,
        made: l.made,
        answers: l.answers,
      }));
      return {
        id: o.id,
        creator: o.creators.name,
        handle: o.creators.handle,
        created: o.created_at.toISOString(),
        status: s.status as Stage,
        currency: o.currency,
        total: Number(o.total_minor),
        details,
        tracking: s.tracking,
        tracking_url: s.tracking_url,
        return_note: s.return_note,
        payment_status: o.status,
        payment: seller
          ? (o.payments.find((p) => ['succeeded', 'partially_refunded'].includes(p.status))?.id ?? null)
          : null,
        ...(seller && { email: o.users.email ?? '' }),
      };
    });
    return { items, next: rows.length > 20 ? items.at(-1)!.id : null };
  }
  app.get('/shop/orders', { config: user, schema: { querystring } }, async (req) =>
    orders({ creator_id: requireCreator(req).creatorId }, req.query.before),
  );
  app.get('/me/shipments', { config: buyer, schema: { querystring } }, async (req) =>
    orders({ user_id: requireAuth(req).userId }, req.query.before),
  );
  app.patch('/shop/orders/:orderId', { config: user, schema: { params, body: update } }, async (req) =>
    editing(req, async (tx, c) => {
      const order_id = req.params.orderId;
      const row = await tx.shipments.findFirst({
        where: { creator_id: c.id, order_id },
        include: { orders: { select: { status: true } } },
      });
      if (!row) throw notFound();
      if (!['paid', 'partially_refunded', 'refunded'].includes(row.orders.status)) throw notFound();
      const { status } = req.body;
      if (
        (row.status !== status && !transitions[row.status as Stage].includes(status)) ||
        (row.orders.status === 'refunded' && !row.status.startsWith('return_')) ||
        (row.status === 'ready' && status === 'done' && !(row.details as Parcel).pickup) ||
        (status === 'sent' && (row.details as Parcel).pickup)
      )
        throw unavailable();
      const result = await tx.shipments.updateMany({
        where: { creator_id: c.id, order_id, status: row.status },
        data: { ...req.body, updated_at: new Date() },
      });
      if (!result.count) throw unavailable();
      if (
        row.status !== status ||
        row.tracking !== req.body.tracking ||
        row.tracking_url !== req.body.tracking_url
      )
        await tx.shop_mail.createMany({ data: [{ order_id, event: status }], skipDuplicates: true });
      return { ok: true };
    }),
  );
  app.post(
    '/me/shipments/:orderId/return',
    { config: buyer, schema: { params, body: z.strictObject({ note: z.string().trim().min(1).max(500) }) } },
    async (req) =>
      db.$transaction(async (tx) => {
        const order_id = req.params.orderId;
        const result = await tx.shipments.updateMany({
          where: {
            order_id,
            orders: { user_id: requireAuth(req).userId, status: { in: ['paid', 'partially_refunded'] } },
            status: { in: ['sent', 'done'] },
          },
          data: { status: 'return_requested', return_note: req.body.note, updated_at: new Date() },
        });
        if (!result.count) throw notFound();
        await tx.shop_mail.createMany({
          data: [{ order_id, event: 'return_requested' }],
          skipDuplicates: true,
        });
        return { ok: true };
      }),
  );
  app.post(
    '/shop/watch',
    {
      config: { ...user, fromPages: true, perMinute: 12 },
      schema: { body: z.strictObject({ product_id: z.uuid(), variant: z.uuid(), active: z.boolean() }) },
    },
    async (req) => {
      const { active, ...target } = req.body;
      const where = { ...target, user_id: requireAuth(req).userId };
      if (active) {
        const p = await db.products.findFirst({
          where: {
            id: target.product_id,
            status: 'published',
            deleted_at: null,
            creators: { status: 'published', deleted_at: null },
          },
        });
        if (!(p?.goods as Goods | null)?.variants.some((v) => v.id === target.variant)) throw notFound();
        await db.shop_watches.createMany({ data: [where], skipDuplicates: true });
      } else await db.shop_watches.deleteMany({ where });
      return { ok: true };
    },
  );
}
