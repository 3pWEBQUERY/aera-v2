import type { Prisma } from '@aera/db';

export const paymentInclude = {
  users: { select: { display_name: true } },
  subscriptions: { select: { tiers_subscriptions_creator_id_tier_idTotiers: { select: { name: true } } } },
  orders: {
    select: {
      order_items: {
        select: { kind: true, posts: { select: { title: true } }, products: { select: { name: true } } },
      },
    },
  },
  refunds: { where: { status: 'succeeded' }, select: { amount_minor: true } },
  transfers: { where: { kind: 'sale' }, take: 1 },
} satisfies Prisma.paymentsInclude;

const amount = (value: bigint | null) => (value === null ? null : Number(value));

/** Schema `StudioPayment`. Gebühren und Anteil fehlen, bis Stripe die Kosten der Zahlung nennt. */
export function paymentView(row: Prisma.paymentsGetPayload<{ include: typeof paymentInclude }>) {
  const item = row.orders?.order_items[0];
  const [transfer] = row.transfers;
  return {
    id: row.id,
    paid_at: row.paid_at,
    kind: item?.kind ?? 'subscription',
    label:
      item?.posts?.title ??
      item?.products?.name ??
      row.subscriptions?.tiers_subscriptions_creator_id_tier_idTotiers.name ??
      '',
    fan_name: row.users.display_name,
    currency: row.currency,
    gross_minor: Number(row.gross_minor),
    tax_minor: Number(row.tax_minor),
    processing_fee_minor: amount(row.processing_fee_minor),
    platform_fee_minor: amount(row.platform_fee_minor),
    platform_fee_bps: row.platform_fee_bps,
    creator_net_minor: amount(row.creator_net_minor),
    refunded_minor: row.refunds.reduce((sum, r) => sum + Number(r.amount_minor), 0),
    status: row.status,
    transfer_status: transfer?.status ?? null,
    transfer_release_at: transfer?.release_at ?? null,
  };
}
