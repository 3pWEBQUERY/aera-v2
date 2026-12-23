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
  refunds: { where: { status: { not: 'failed' } }, select: { amount_minor: true, status: true } },
  // Meist eine; nach einer gewonnenen Rückbuchung kommt eine zweite dazu, dann zählt die neuste.
  transfers: { where: { kind: 'sale' }, orderBy: { id: 'desc' }, take: 1 },
  ledger_transactions: {
    where: { kind: { in: ['refund', 'dispute', 'dispute_won'] } },
    select: { ledger_entries: { where: { account: 'creator_balance' }, select: { amount_minor: true } } },
  },
} satisfies Prisma.paymentsInclude;

const total = (rows: { amount_minor: bigint }[]) =>
  rows.reduce((sum, row) => sum + Number(row.amount_minor), 0);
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
      row.item_name ??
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
    refunded_minor: total(row.refunds.filter((refund) => refund.status === 'succeeded')),
    refund_pending_minor: total(row.refunds.filter((refund) => refund.status === 'pending')),
    creator_returned_minor: total(row.ledger_transactions.flatMap((booking) => booking.ledger_entries)),
    status: row.status,
    transfer_status: transfer?.status ?? null,
    transfer_release_at: transfer?.status === 'scheduled' ? transfer.release_at : null,
  };
}
