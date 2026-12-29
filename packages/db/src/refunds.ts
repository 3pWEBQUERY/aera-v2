import type { DbLike, refunds } from './index';
import { alignCredit } from './credits';
import { bookReferralShare } from './referrals';
import { returnShares } from './splits';

/*
 * Erstattungen und Rückbuchungen. Wer erstatten will, ruft `requestRefund` in seiner Transaktion auf; der Worker löst
 * sie innert einer Minute bei Stripe aus und bucht mit `applyRefund`. Das Kontobuch ist dabei massgebend: Was für eine
 * Zahlung auf `creator_balance` steht, schulden wir dem Creator (negativ) oder er uns (positiv).
 */

export type RefundReason =
  | 'requested'
  | 'message_unanswered'
  | 'request_declined'
  | 'request_canceled'
  | 'request_expired'
  | 'booking_canceled'
  | 'booking_missed'
  | 'session_canceled'
  | 'session_missed'
  | 'question_unanswered'
  | 'question_removed'
  | 'moderation'
  | 'duplicate'
  | 'fraud'
  | 'withdrawal';

/** Darum geht eine Erstattung nicht: `not_refundable` (nicht bezahlt, ganz erstattet, Streitfall) oder `too_much`. */
export class RefundError extends Error {
  constructor(readonly code: 'not_refundable' | 'too_much') {
    super(code);
  }
}

const lock = (tx: DbLike, paymentId: string) =>
  tx.$queryRaw`select id from payments where id = ${paymentId}::uuid for update`;

/** Merkt eine Erstattung vor, ohne Betrag den ganzen Rest. Dieselbe `id` legt nur eine an. */
export async function requestRefund(
  tx: DbLike,
  request: {
    paymentId: string;
    reason: RefundReason;
    amount?: number;
    /** Leer heisst automatisch. */
    initiatedBy?: string;
    id?: string;
  },
): Promise<refunds> {
  await lock(tx, request.paymentId);
  const known = request.id && (await tx.refunds.findUnique({ where: { id: request.id } }));
  if (known) return known;
  const payment = await tx.payments.findUniqueOrThrow({
    where: { id: request.paymentId },
    include: { refunds: { where: { status: { not: 'failed' } } } },
  });
  const rest =
    Number(payment.gross_minor) - payment.refunds.reduce((sum, row) => sum + Number(row.amount_minor), 0);
  if (!['succeeded', 'partially_refunded'].includes(payment.status) || rest <= 0) {
    throw new RefundError('not_refundable');
  }
  const amount = request.amount ?? rest;
  if (amount > rest) throw new RefundError('too_much');
  return tx.refunds.create({
    data: {
      id: request.id,
      creator_id: payment.creator_id,
      payment_id: payment.id,
      amount_minor: amount,
      reason: request.reason,
      initiated_by: request.initiatedBy,
    },
  });
}

/**
 * Bucht Geld, das an den Fan zurückgeht, oder mit negativem Betrag Geld, das wiederkommt. Der Creator gibt nur seinen
 * Anteil zurück; auf ihre Gebühr verzichtet die Plattform und die Kosten der Zahlung trägt sie (AN-3).
 */
async function book(
  tx: DbLike,
  paymentId: string,
  kind: 'refund' | 'dispute' | 'dispute_won',
  sourceKey: string,
  amount: number,
) {
  if (await tx.ledger_transactions.count({ where: { source_key: sourceKey } })) return;
  const payment = await tx.payments.findUniqueOrThrow({ where: { id: paymentId } });
  if (payment.creator_net_minor === null) throw new Error('Die Zahlung ist noch nicht abgerechnet');
  const gross = Number(payment.gross_minor);
  const before = await returned(tx, paymentId);
  const after = Math.min(gross, Math.max(0, before + amount));
  // Anteile aus der Summe statt je Buchung gerundet: So geht jede volle Erstattung genau auf.
  const share = (part: bigint | null) =>
    Math.round((Number(part) * after) / gross) - Math.round((Number(part) * before) / gross);
  const tax = share(payment.tax_minor);
  const platformFee = share(payment.platform_fee_minor);
  const creator = share(payment.creator_net_minor);
  const { creator_id, currency } = payment;
  await tx.ledger_transactions.create({
    data: {
      kind,
      payment_id: paymentId,
      source_key: sourceKey,
      ledger_entries: {
        create: (
          [
            ['gross', before - after],
            ['tax', tax],
            ['platform_fee', platformFee],
            ['creator_balance', creator],
            ['platform_cost', after - before - tax - platformFee - creator],
          ] as const
        )
          .filter(([, value]) => value !== 0)
          .map(([account, amount_minor]) => ({ creator_id, account, currency, amount_minor })),
      },
    },
  });
  await returnShares(tx, payment, sourceKey, { gross, before, after });
  // Mit der Gebühr geht auch der Anteil dessen zurück, der den Creator geworben hat (W-2).
  await bookReferralShare(tx, { paymentId, platformFee: -platformFee, sourceKey });
}

/** Wie viel von einer Zahlung an den Fan zurückging. */
async function returned(tx: DbLike, paymentId: string) {
  const { _sum } = await tx.ledger_entries.aggregate({
    where: {
      account: 'gross',
      ledger_transactions: { payment_id: paymentId, kind: { in: ['refund', 'dispute', 'dispute_won'] } },
    },
    _sum: { amount_minor: true },
  });
  return -Number(_sum.amount_minor ?? 0);
}

/** Was eine Seite aus einer Zahlung zu viel erhalten hat; negativ, was ihr noch zusteht. */
export async function creatorOwes(tx: DbLike, paymentId: string, creator_id: string) {
  const { _sum } = await tx.ledger_entries.aggregate({
    where: { creator_id, account: 'creator_balance', ledger_transactions: { payment_id: paymentId } },
    _sum: { amount_minor: true },
  });
  return Number(_sum.amount_minor ?? 0);
}

/** Passt vorgemerkte Überweisungen an. Schon überwiesenes Geld holt der Worker zurück (`creatorOwes`). */
async function planTransfers(tx: DbLike, paymentId: string) {
  const { creator_id, currency } = await tx.payments.findUniqueOrThrow({ where: { id: paymentId } });
  const shares = await tx.split_shares.findMany({ where: { payment_id: paymentId } });
  const plan = { payment_id: paymentId, currency };
  await planTransfer(tx, { ...plan, creator_id, kind: 'sale' });
  for (const id of new Set(shares.map((share) => share.creator_id)))
    await planTransfer(tx, { ...plan, creator_id: id, kind: 'split' });
}

async function planTransfer(
  tx: DbLike,
  plan: { payment_id: string; creator_id: string; currency: string; kind: 'sale' | 'split' },
) {
  const { payment_id, creator_id } = plan;
  const due = Math.max(0, -(await creatorOwes(tx, payment_id, creator_id)));
  const planned = await tx.transfers.findFirst({
    where: { payment_id, creator_id, status: { in: ['scheduled', 'awaiting_delivery', 'held'] } },
  });
  if (planned) {
    await tx.transfers.update({
      where: { id: planned.id },
      data: due ? { amount_minor: due } : { status: 'canceled' },
    });
  } else if (due) {
    await tx.transfers.create({ data: { ...plan, amount_minor: due, release_at: new Date() } });
  }
}

/**
 * Richtet Stand, Überweisung und Zugang nach dem, was zurückging. Ergibt die Mitgliedschaft, die enden muss, weil ihre
 * laufende Zeit ganz erstattet ist; ohne das würde der Fan weiter belastet.
 */
async function settle(tx: DbLike, paymentId: string) {
  await planTransfers(tx, paymentId);
  const payment = await tx.payments.findUniqueOrThrow({
    where: { id: paymentId },
    include: { disputes: { where: { status: { not: 'won' } } }, subscriptions: true },
  });
  const back = await returned(tx, paymentId);
  const full = back >= Number(payment.gross_minor);
  const disputed = await tx.ledger_transactions.count({
    where: { source_key: { in: payment.disputes.map((dispute) => `dispute/${dispute.stripe_dispute_id}`) } },
  });
  const status = disputed ? 'disputed' : full ? 'refunded' : back ? 'partially_refunded' : 'succeeded';
  await tx.payments.update({ where: { id: paymentId }, data: { status } });

  if (payment.order_id) {
    await tx.orders.update({
      where: { id: payment.order_id },
      data: { status: status === 'succeeded' ? 'paid' : status },
    });
    // Ein verschenkter Zugang gehört der beschenkten Person und endet trotzdem mit der Zahlung.
    const gifts = await tx.gifts.findMany({ where: { order_items: { order_id: payment.order_id } } });
    const access = {
      OR: [
        { source_type: 'order', source_id: payment.order_id },
        { source_type: 'gift', source_id: { in: gifts.map((gift) => gift.id) } },
      ],
    };
    await alignCredit(tx, payment.order_id);
    if (full) {
      await tx.entitlements.updateMany({
        where: { ...access, revoked_at: null },
        data: { revoked_at: new Date(), revoke_reason: disputed ? 'dispute' : 'refund' },
      });
      // Auf eine erstattete Nachricht schuldet der Creator keine Antwort mehr.
      await tx.paid_messages.updateMany({
        where: { order_id: payment.order_id, status: 'awaiting_reply' },
        data: { status: 'refunded', resolved_at: new Date() },
      });
      await tx.requests.updateMany({
        where: { order_id: payment.order_id, status: { in: ['open', 'accepted', 'delivering'] } },
        data: { status: 'refunded', closed_at: new Date() },
      });
      await tx.bookings.updateMany({
        where: { order_id: payment.order_id, status: { in: ['booked', 'taken'] } },
        data: { status: 'refunded', closed_at: new Date() },
      });
      await tx.group_seats.updateMany({
        where: { order_id: payment.order_id, status: { in: ['booked', 'taken'] } },
        data: { status: 'refunded', closed_at: new Date() },
      });
      await tx.forum_paid_questions.updateMany({
        where: { order_id: payment.order_id, status: 'open' },
        data: { status: 'refunded', resolved_at: new Date() },
      });
    } else {
      await tx.entitlements.updateMany({
        where: { ...access, revoke_reason: { in: ['refund', 'dispute'] } },
        data: { revoked_at: null, revoke_reason: null },
      });
    }
    return null;
  }
  const membership = payment.subscriptions!;
  if (!full || membership.ended_at) return null;
  const later = await tx.payments.count({
    where: { subscription_id: membership.id, paid_at: { gt: payment.paid_at! } },
  });
  if (later || !membership.stripe_subscription_id) return null;
  // Der Aufrufer kündigt die Mitgliedschaft in derselben Transaktion. Der Zugang
  // darf nicht bis zur Zustellung des separaten Kündigungsereignisses bestehen bleiben.
  await tx.entitlements.updateMany({
    where: { source_type: 'subscription', source_id: membership.id, revoked_at: null },
    data: { revoked_at: new Date(), revoke_reason: disputed ? 'dispute' : 'refund' },
  });
  return membership.stripe_subscription_id;
}

/** Übernimmt den Stand einer Erstattung bei Stripe. Auch eine wartende bucht sofort, denn Stripe hat das Geld belastet. */
export async function applyRefund(
  tx: DbLike,
  refundId: string,
  now: { stripeId: string; status: 'pending' | 'succeeded' | 'failed' },
) {
  const { payment_id } = await tx.refunds.findUniqueOrThrow({ where: { id: refundId } });
  await lock(tx, payment_id);
  const refund = await tx.refunds.update({
    where: { id: refundId },
    data: { stripe_refund_id: now.stripeId, status: now.status },
  });
  const key = `refund/${now.stripeId}`;
  const amount = Number(refund.amount_minor);
  if (now.status !== 'failed') await book(tx, payment_id, 'refund', key, amount);
  else if (await tx.ledger_transactions.count({ where: { source_key: key } })) {
    await book(tx, payment_id, 'refund', `${key}/failed`, -amount);
  }
  return settle(tx, payment_id);
}

export interface DisputeState {
  stripeId: string;
  amount: number;
  reason: string;
  status: 'needs_response' | 'under_review' | 'won' | 'lost';
  /** Bei einer blossen Anfrage der Bank bleibt das Geld vorerst da. */
  withdrawn: boolean;
  /** Gebühren von Stripe für den Streitfall bis jetzt, in der Währung der Zahlung. */
  fee: number;
  evidenceDueAt: Date | null;
}

/** Die Gebühr trägt die Plattform (AN-3). Stripe kann sie später ergänzen oder zurückgeben, darum zählt der Unterschied. */
async function bookDisputeFee(tx: DbLike, paymentId: string, disputeId: string, fee: number) {
  const key = `dispute/${disputeId}/fee/`;
  const booked = await tx.ledger_transactions.findMany({
    where: { source_key: { startsWith: key } },
    include: { ledger_entries: { where: { account: 'platform_cost' } } },
  });
  const known = booked
    .flatMap((row) => row.ledger_entries)
    .reduce((sum, e) => sum + Number(e.amount_minor), 0);
  if (fee === known) return;
  const { creator_id, currency } = await tx.payments.findUniqueOrThrow({ where: { id: paymentId } });
  const entry = (account: string, amount_minor: number) => ({ creator_id, account, currency, amount_minor });
  await tx.ledger_transactions.create({
    data: {
      kind: 'adjustment',
      payment_id: paymentId,
      source_key: `${key}${booked.length + 1}`,
      ledger_entries: {
        create: [entry('processing_fee', known - fee), entry('platform_cost', fee - known)],
      },
    },
  });
}

/** Übernimmt den Stand einer Rückbuchung. Sie belastet den Creator sofort; gewinnt er, kommt sein Anteil zurück. */
export async function applyDispute(tx: DbLike, paymentId: string, now: DisputeState) {
  await lock(tx, paymentId);
  const { creator_id } = await tx.payments.findUniqueOrThrow({ where: { id: paymentId } });
  const state = { status: now.status, evidence_due_at: now.evidenceDueAt, updated_at: new Date() };
  await tx.disputes.upsert({
    where: { stripe_dispute_id: now.stripeId },
    create: {
      ...state,
      creator_id,
      payment_id: paymentId,
      stripe_dispute_id: now.stripeId,
      amount_minor: now.amount,
      reason: now.reason,
    },
    update: state,
  });
  const key = `dispute/${now.stripeId}`;
  if (now.withdrawn) await book(tx, paymentId, 'dispute', key, now.amount);
  else if (now.status === 'won' && (await tx.ledger_transactions.count({ where: { source_key: key } }))) {
    await book(tx, paymentId, 'dispute_won', `${key}/won`, -now.amount);
  }
  await bookDisputeFee(tx, paymentId, now.stripeId, now.fee);
  return settle(tx, paymentId);
}
