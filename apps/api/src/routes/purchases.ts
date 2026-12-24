import { giftLabel } from '@aera/core/gifts';
import { giftName } from '@aera/db/gifts';
import { passLabel } from '@aera/core/passes';
import type { Locale } from '@aera/core/queues';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import type { Env } from '../env';
import { money, publicCreators } from '../lib/fan-views';
import { licenseKeysOf } from '../lib/license-keys';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { notFound } from '../lib/problem';
import { renderReceipt } from '../lib/receipt';
import { requestLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export const orderInclude = {
  creators: true,
  payments: true,
  requests: { select: { title: true } },
  bookings: { select: { title: true } },
  group_seats: { select: { group_sessions: { select: { title: true } } } },
  order_items: {
    include: {
      posts: true,
      products: true,
      courses: true,
      bundles: true,
      passes: true,
      gifts: { include: { tiers: true, posts: true } },
    },
  },
} satisfies Prisma.ordersInclude;
type OrderRow = Prisma.ordersGetPayload<{ include: typeof orderInclude }>;
export const paymentInclude = {
  creators: true,
  orders: { include: { order_items: { include: { gifts: true } } } },
} satisfies Prisma.paymentsInclude;
type PaymentRow = Prisma.paymentsGetPayload<{ include: typeof paymentInclude }>;

const names = {
  de: {
    tip: 'Trinkgeld',
    paid_message: 'Bezahlte Nachricht',
    message_unlock: 'Anhang',
    request: 'Wunsch-Anfrage',
    booking: 'Video-Call',
    group_session: 'Gruppen-Session',
    question: 'Frage im Forum',
    other: 'Kauf',
  },
  en: {
    tip: 'Tip',
    paid_message: 'Paid message',
    message_unlock: 'Attachment',
    request: 'Request',
    booking: 'Video call',
    group_session: 'Group session',
    question: 'Forum question',
    other: 'Purchase',
  },
};
const kindName = (kind: string | undefined, locale: Locale) =>
  names[locale][kind as keyof (typeof names)['de']] ?? names[locale].other;
const itemLabel = (item: OrderRow['order_items'][number], locale: Locale, requested?: string) =>
  (item.gifts && giftLabel(locale, giftName(item.gifts), item.gifts.months)) ??
  item.posts?.title ??
  item.products?.name ??
  item.courses?.name ??
  item.bundles?.name ??
  (item.passes && passLabel(locale, item.passes.hours)) ??
  requested ??
  kindName(item.kind, locale);
const paymentLabel = (payment: PaymentRow, locale: Locale) =>
  payment.item_name ?? kindName(payment.orders?.order_items[0]?.kind, locale);

/** Begonnenes, das nie bezahlt wurde, ist kein Kauf. */
export const paid = { status: { in: ['paid', 'refunded', 'partially_refunded', 'disputed'] } };

/** Schema `Order`, je Kennung. Lizenzschlüssel sieht nur, wer sie gekauft hat, nicht die Support-Ansicht. */
export async function orderViews(
  db: DbLike,
  env: Env,
  rows: OrderRow[],
  userId: string,
  locale: Locale,
  { withKeys }: { withKeys: boolean },
) {
  const creators = await publicCreators(
    db,
    env,
    rows.map((row) => row.creators),
    userId,
  );
  const licensed = rows.flatMap((row) =>
    row.order_items.flatMap(({ products }) => (products?.kind === 'license_key' ? [products.id] : [])),
  );
  const keys = withKeys ? await licenseKeysOf(db, env, userId, licensed) : null;
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        creator: creators.get(row.creator_id)!,
        items: row.order_items.map((item) => ({
          kind: item.kind,
          label: itemLabel(
            item,
            locale,
            row.requests?.title ?? row.bookings?.title ?? row.group_seats?.group_sessions.title,
          ),
          amount: money(item.amount_minor, row.currency),
          // Die Schlüssel aus einem Bundle stehen beim einzelnen Produkt in der Bibliothek.
          license_key: (item.product_id && keys?.get(item.id)) || null,
        })),
        total: money(row.total_minor, row.currency),
        status: row.status,
        paid_at: row.paid_at,
        receipt_available: row.payments.some((payment) => payment.receipt_number !== null),
      },
    ]),
  );
}

/** Schema `Payment`, je Kennung. */
export async function paymentViews(db: DbLike, env: Env, rows: PaymentRow[], userId: string, locale: Locale) {
  const creators = await publicCreators(
    db,
    env,
    rows.map((row) => row.creators),
    userId,
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        creator: creators.get(row.creator_id)!,
        label: paymentLabel(row, locale),
        amount: money(row.gross_minor, row.currency),
        status: row.status,
        method: row.method,
        paid_at: row.paid_at,
        receipt_number: row.receipt_number,
        gift_code: row.orders?.order_items[0]?.gifts?.code ?? null,
      },
    ]),
  );
}

/** Eigene Käufe, Zahlungen und Belege (F-5). Auch Gäste sehen sie. */
export async function purchaseRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { access: 'user', guests: true } as const;

  app.get('/orders', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { userId: user_id } = requireAuth(request);
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.orders.findMany({
      where: { ...where, ...paid, user_id },
      ...args,
      include: orderInclude,
    });
    const items = await orderViews(db, env, rows, user_id, requestLocale(request), { withKeys: true });
    return page(rows, request.query.limit, (row) => items.get(row.id)!);
  });

  app.get(
    '/orders/:orderId',
    { config, schema: { params: z.object({ orderId: z.uuid() }) } },
    async (request) => {
      const { userId: user_id } = requireAuth(request);
      const { orderId: id } = request.params;
      const row = await db.orders.findFirst({ where: { ...paid, id, user_id }, include: orderInclude });
      if (!row) throw notFound();
      return (await orderViews(db, env, [row], user_id, requestLocale(request), { withKeys: true })).get(id);
    },
  );

  app.get('/me/payments', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { userId: user_id } = requireAuth(request);
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.payments.findMany({
      where: { ...where, user_id },
      ...args,
      include: paymentInclude,
    });
    const items = await paymentViews(db, env, rows, user_id, requestLocale(request));
    return page(rows, request.query.limit, (row) => items.get(row.id)!);
  });

  app.get(
    '/me/payments/:paymentId/receipt',
    { config: { ...config, perMinute: 30 }, schema: { params: z.object({ paymentId: z.uuid() }) } },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const payment = await db.payments.findFirst({
        where: { id: request.params.paymentId, user_id, receipt_number: { not: null } },
        include: {
          ...paymentInclude,
          users: true,
          tax_records: true,
          refunds: { where: { status: 'succeeded' }, orderBy: { created_at: 'asc' } },
        },
      });
      if (!payment) throw notFound();
      const locale = requestLocale(request);
      const [vat] = payment.tax_records;
      const pdf = await renderReceipt({
        locale,
        number: payment.receipt_number!,
        paidAt: payment.paid_at!,
        seller: { name: env.LEGAL_NAME ?? 'Ovateo', address: env.LEGAL_ADDRESS ?? null },
        buyer: payment.users.email ?? '',
        creator: payment.creators.name,
        item: paymentLabel(payment, locale),
        method: payment.method,
        currency: payment.currency,
        gross: Number(payment.gross_minor),
        vat: vat ? { amount: Number(vat.tax_minor), rateBps: vat.rate_bps, number: vat.vat_number } : null,
        refunds: payment.refunds.map((row) => ({ amount: Number(row.amount_minor), at: row.created_at })),
      });
      return reply
        .type('application/pdf')
        .header('content-disposition', `attachment; filename="ovateo-${payment.receipt_number}.pdf"`)
        .header('cache-control', 'private, no-store')
        .send(pdf);
    },
  );
}
