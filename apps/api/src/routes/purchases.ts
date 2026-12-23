import type { Locale } from '@aera/core/queues';
import type { Prisma } from '@aera/db';
import { z } from 'zod';
import { money, publicCreators } from '../lib/fan-views';
import { licenseKeysOf } from '../lib/license-keys';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { notFound } from '../lib/problem';
import { renderReceipt } from '../lib/receipt';
import { requestLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const orderInclude = {
  creators: true,
  payments: true,
  order_items: { include: { posts: true, products: true } },
} satisfies Prisma.ordersInclude;
type OrderRow = Prisma.ordersGetPayload<{ include: typeof orderInclude }>;
const paymentInclude = {
  creators: true,
  orders: { include: { order_items: true } },
} satisfies Prisma.paymentsInclude;
type PaymentRow = Prisma.paymentsGetPayload<{ include: typeof paymentInclude }>;

const names = {
  de: { tip: 'Trinkgeld', paid_message: 'Bezahlte Nachricht', message_unlock: 'Anhang', other: 'Kauf' },
  en: { tip: 'Tip', paid_message: 'Paid message', message_unlock: 'Attachment', other: 'Purchase' },
};
const kindName = (kind: string | undefined, locale: Locale) =>
  names[locale][kind as 'tip' | 'paid_message' | 'message_unlock'] ?? names[locale].other;
const itemLabel = (item: OrderRow['order_items'][number], locale: Locale) =>
  item.posts?.title ?? item.products?.name ?? kindName(item.kind, locale);
const paymentLabel = (payment: PaymentRow, locale: Locale) =>
  payment.item_name ?? kindName(payment.orders?.order_items[0]?.kind, locale);

/** Eigene Käufe, Zahlungen und Belege (F-5). Auch Gäste sehen sie. */
export async function purchaseRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { access: 'user', guests: true } as const;
  /** Begonnenes, das nie bezahlt wurde, ist kein Kauf. */
  const paid = { status: { in: ['paid', 'refunded', 'partially_refunded', 'disputed'] } };

  async function orderViews(rows: OrderRow[], userId: string, locale: Locale) {
    const creators = await publicCreators(
      db,
      env,
      rows.map((row) => row.creators),
      userId,
    );
    const keys = await licenseKeysOf(
      db,
      env,
      userId,
      rows.flatMap((row) =>
        row.order_items.flatMap(({ products }) => (products?.kind === 'license_key' ? [products.id] : [])),
      ),
    );
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          creator: creators.get(row.creator_id)!,
          items: row.order_items.map((item) => ({
            kind: item.kind,
            label: itemLabel(item, locale),
            amount: money(item.amount_minor, row.currency),
            license_key: keys.get(item.id) ?? null,
          })),
          total: money(row.total_minor, row.currency),
          status: row.status,
          paid_at: row.paid_at,
          receipt_available: row.payments.some((payment) => payment.receipt_number !== null),
        },
      ]),
    );
  }

  app.get('/orders', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { userId: user_id } = requireAuth(request);
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.orders.findMany({
      where: { ...where, ...paid, user_id },
      ...args,
      include: orderInclude,
    });
    const items = await orderViews(rows, user_id, requestLocale(request));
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
      return (await orderViews([row], user_id, requestLocale(request))).get(id);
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
    const creators = await publicCreators(
      db,
      env,
      rows.map((row) => row.creators),
      user_id,
    );
    return page(rows, request.query.limit, (row) => ({
      id: row.id,
      creator: creators.get(row.creator_id)!,
      label: paymentLabel(row, requestLocale(request)),
      amount: money(row.gross_minor, row.currency),
      status: row.status,
      method: row.method,
      paid_at: row.paid_at,
      receipt_number: row.receipt_number,
    }));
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
          refunds: { where: { status: 'succeeded' }, orderBy: { created_at: 'asc' } },
        },
      });
      if (!payment) throw notFound();
      const locale = requestLocale(request);
      const pdf = await renderReceipt({
        locale,
        number: payment.receipt_number!,
        paidAt: payment.paid_at!,
        seller: { name: env.LEGAL_NAME ?? 'aera', address: env.LEGAL_ADDRESS ?? null },
        buyer: payment.users.email ?? '',
        creator: payment.creators.name,
        item: paymentLabel(payment, locale),
        method: payment.method,
        currency: payment.currency,
        gross: Number(payment.gross_minor),
        tax: Number(payment.tax_minor),
        refunds: payment.refunds.map((row) => ({ amount: Number(row.amount_minor), at: row.created_at })),
      });
      return reply
        .type('application/pdf')
        .header('content-disposition', `attachment; filename="aera-${payment.receipt_number}.pdf"`)
        .header('cache-control', 'private, no-store')
        .send(pdf);
    },
  );
}
