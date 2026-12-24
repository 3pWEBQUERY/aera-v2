import type { DbLike, Prisma, refunds } from '@aera/db';
import { RefundError, requestRefund } from '@aera/db/refunds';
import { z } from 'zod';
import type { Env } from '../env';
import { invalidField, Problem } from './problem';
import { stableId } from './secrets';

/** Was es braucht, um zu sagen, wofür eine Zahlung war. */
export const paymentLabelInclude = {
  subscriptions: { select: { tiers_subscriptions_creator_id_tier_idTotiers: { select: { name: true } } } },
  orders: {
    select: {
      order_items: {
        select: {
          kind: true,
          posts: { select: { title: true } },
          products: { select: { name: true } },
          courses: { select: { name: true } },
          bundles: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.paymentsInclude;

export const paymentInclude = {
  ...paymentLabelInclude,
  users: { select: { display_name: true } },
  refunds: { orderBy: { created_at: 'desc' }, select: { amount_minor: true, status: true } },
  // Meist eine; nach einer gewonnenen Rückbuchung kommt eine zweite dazu, dann zählt die neuste.
  transfers: { where: { kind: 'sale' }, orderBy: { id: 'desc' }, take: 1 },
  ledger_transactions: {
    where: { kind: { in: ['refund', 'dispute', 'dispute_won', 'split'] } },
    select: {
      kind: true,
      ledger_entries: {
        where: { account: 'creator_balance' },
        select: { creator_id: true, amount_minor: true },
      },
    },
  },
} satisfies Prisma.paymentsInclude;

const total = (rows: { amount_minor: bigint }[]) =>
  rows.reduce((sum, row) => sum + Number(row.amount_minor), 0);
const amount = (value: bigint | null) => (value === null ? null : Number(value));

export function paymentLabel(row: Prisma.paymentsGetPayload<{ include: typeof paymentLabelInclude }>) {
  const item = row.orders?.order_items[0];
  return {
    kind: item?.kind ?? 'subscription',
    label:
      row.item_name ??
      item?.posts?.title ??
      item?.products?.name ??
      item?.courses?.name ??
      item?.bundles?.name ??
      row.subscriptions?.tiers_subscriptions_creator_id_tier_idTotiers.name ??
      '',
  };
}

/** Schema `StudioPayment`. Gebühren und Anteil fehlen, bis Stripe die Kosten der Zahlung nennt. */
export function paymentView(row: Prisma.paymentsGetPayload<{ include: typeof paymentInclude }>) {
  const [transfer] = row.transfers;
  const [lastRefund] = row.refunds;
  const moved = (split: boolean) =>
    total(
      row.ledger_transactions
        .filter((booking) => (booking.kind === 'split') === split)
        .flatMap((booking) => booking.ledger_entries)
        .filter((entry) => entry.creator_id === row.creator_id),
    );
  return {
    id: row.id,
    paid_at: row.paid_at,
    ...paymentLabel(row),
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
    // Nur die neuste zählt: Klappt ein weiterer Versuch, ist die abgelehnte erledigt.
    refund_failed_minor: lastRefund?.status === 'failed' ? Number(lastRefund.amount_minor) : 0,
    creator_returned_minor: moved(false),
    shared_minor: moved(true),
    status: row.status,
    transfer_status: transfer?.status ?? null,
    transfer_release_at: transfer?.status === 'scheduled' ? transfer.release_at : null,
  };
}

/** Schema `RefundInput`. */
export const refundBody = z.strictObject({
  amount_minor: z.int().min(1).optional(),
  reason: z.enum(['requested', 'moderation', 'duplicate', 'fraud', 'withdrawal']),
});

/** Schema `Refund`. */
export const refundView = (refund: refunds, currency: string) => ({
  id: refund.id,
  payment_id: refund.payment_id,
  amount: { amount_minor: Number(refund.amount_minor), currency },
  reason: refund.reason,
  status: refund.status,
  created_at: refund.created_at,
});

/** Merkt eine Erstattung vor. Auslösen und buchen erledigt der Worker; derselbe Schlüssel erstattet nur einmal. */
export async function refundPayment(
  tx: DbLike,
  env: Env,
  request: {
    payment: { id: string };
    input: z.infer<typeof refundBody>;
    key: string;
    userId: string;
  },
) {
  const { payment, input, key, userId } = request;
  const id = stableId(env, 'refund', payment.id, key);
  try {
    // Zuerst sperren, sonst hielten sich zwei gleiche Anfragen beide für die erste.
    await tx.$queryRaw`select id from payments where id = ${payment.id}::uuid for update`;
    const created = !(await tx.refunds.count({ where: { id } }));
    const refund = await requestRefund(tx, {
      id,
      paymentId: payment.id,
      reason: input.reason,
      amount: input.amount_minor,
      initiatedBy: userId,
    });
    return { refund, created };
  } catch (err) {
    if (!(err instanceof RefundError)) throw err;
    if (err.code === 'too_much') {
      throw invalidField('amount_minor', 'too_much', 'Mehr als der noch nicht erstattete Betrag');
    }
    throw new Problem(409, err.code, 'Diese Zahlung lässt sich nicht erstatten');
  }
}
