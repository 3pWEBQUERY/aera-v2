import type { Db, DbLike } from '@aera/db';
import { bookPayment } from '@aera/db/purchases';
import { applyRefund, creatorOwes } from '@aera/db/refunds';
import { RefundRefused, type Payments } from './payments';

const BATCH = 50;
const HOUR = 3600_000;
type Report = (err: unknown, id: string) => void;

/** Bucht Zahlungen, deren Abrechnung mit keinem Ereignis angekommen ist. */
export async function bookOpenPayments(db: Db, payments: Payments, report: Report) {
  const open = await db.payments.findMany({
    where: {
      status: 'succeeded',
      creator_net_minor: null,
      stripe_charge_id: { not: null },
      created_at: { lt: new Date(Date.now() - 2 * 60_000) },
    },
    orderBy: { created_at: 'desc' },
    take: BATCH,
  });
  for (const { id, stripe_charge_id } of open) {
    try {
      const { costs } = await payments.charge(stripe_charge_id!);
      if (costs) await db.$transaction((tx) => bookPayment(tx, id, costs));
    } catch (err) {
      report(err, id);
    }
  }
}

/** Was von einem Betrag des Fans in der Währung ankommt, in der Stripe die Zahlung abgerechnet hat. */
const settled = (amount: number, payment: { settlement_rate: unknown }) =>
  Math.floor(amount * Number(payment.settlement_rate));
/** Zeit für die Anfrage an Stripe, während die Zahlung gesperrt ist. */
const CALL = { timeout: 30_000 };
const lock = (tx: DbLike, paymentId: string) =>
  tx.$queryRaw`select id from payments where id = ${paymentId}::uuid for update`;

/**
 * Überweist fällige Anteile an die Creator. Geld fliesst nur auf ein aktives Auszahlungskonto, nach der ersten Prüfung
 * der Seite (A-1) und solange niemand die Auszahlung angehalten hat.
 */
export async function sendTransfers(db: Db, payments: Payments, report: Report) {
  const due = await db.transfers.findMany({
    where: {
      kind: 'sale',
      status: 'scheduled',
      release_at: { lte: new Date() },
      creators: {
        status: { not: 'suspended' },
        review_status: 'approved',
        payouts_held_at: null,
        payout_accounts: { payouts_enabled: true },
      },
    },
    orderBy: { release_at: 'asc' },
    take: BATCH,
  });
  for (const { id, payment_id } of due) {
    try {
      await db.$transaction(async (tx) => {
        // Eine Erstattung ändert den Betrag; sie wartet, bis die Überweisung steht, und umgekehrt.
        await lock(tx, payment_id!);
        const transfer = await tx.transfers.findUniqueOrThrow({
          where: { id },
          include: { payments: true, creators: { include: { payout_accounts: true } } },
        });
        if (transfer.status !== 'scheduled') return;
        const { creator_id, currency } = transfer;
        const payment = transfer.payments!;
        const amount = Number(transfer.amount_minor);
        const again = await tx.transfers.count({
          where: { payment_id, stripe_transfer_id: { not: null } },
        });
        const stripeId = await payments.transfer({
          transferId: id,
          amount: Math.max(1, settled(amount, payment)),
          currency: payment.settlement_currency!,
          account: transfer.creators.payout_accounts!.stripe_account_id,
          charge: again ? undefined : payment.stripe_charge_id!,
        });
        await tx.transfers.update({ where: { id }, data: { status: 'sent', stripe_transfer_id: stripeId } });
        await tx.ledger_transactions.create({
          data: {
            kind: 'transfer',
            payment_id,
            source_key: `transfer/${stripeId}`,
            ledger_entries: {
              create: [
                { creator_id, account: 'creator_balance', currency, amount_minor: amount },
                { creator_id, account: 'creator_transferred', currency, amount_minor: -amount },
              ],
            },
          },
        });
      }, CALL);
    } catch (err) {
      report(err, id);
      await db.transfers.updateMany({
        where: { id, status: 'scheduled' },
        data: { release_at: new Date(Date.now() + HOUR) },
      });
    }
  }
}

/** Löst vorgemerkte Erstattungen bei Stripe aus. */
export async function sendRefunds(db: Db, payments: Payments, report: Report) {
  const open = await db.refunds.findMany({
    where: { status: 'pending', stripe_refund_id: null, payments: { creator_net_minor: { not: null } } },
    orderBy: { created_at: 'asc' },
    take: BATCH,
  });
  for (const { id, payment_id } of open) {
    try {
      await db.$transaction(async (tx) => {
        await lock(tx, payment_id);
        const refund = await tx.refunds.findUniqueOrThrow({ where: { id }, include: { payments: true } });
        if (refund.status !== 'pending' || refund.stripe_refund_id) return;
        const state = await payments.refund({
          refundId: id,
          charge: refund.payments.stripe_charge_id!,
          amount: Number(refund.amount_minor),
        });
        const ended = await applyRefund(tx, id, state);
        if (ended) await payments.endMembership(ended);
      }, CALL);
    } catch (err) {
      report(err, id);
      if (err instanceof RefundRefused) {
        await db.refunds.updateMany({
          where: { id, stripe_refund_id: null },
          data: { status: 'failed' },
        });
      }
    }
  }
}

/** Holt von den Creatorn zurück, was nach einer Erstattung oder Rückbuchung zu viel überwiesen ist. */
export async function reverseTransfers(db: Db, payments: Payments, report: Report) {
  const open = await db.$queryRaw<{ payment_id: string }[]>`
    select t.payment_id
    from ledger_entries e
    join ledger_transactions t on t.id = e.transaction_id
    where e.account = 'creator_balance' and exists (
      select 1 from transfers s
      where s.payment_id = t.payment_id and s.status = 'sent' and s.release_at <= now()
    )
    group by t.payment_id
    having sum(e.amount_minor) > 0
    limit ${BATCH}`;
  for (const { payment_id } of open) {
    try {
      await db.$transaction(async (tx) => {
        await lock(tx, payment_id);
        let rest = await creatorOwes(tx, payment_id);
        const sent = await tx.transfers.findMany({
          where: { payment_id, status: 'sent' },
          include: { payments: true },
          orderBy: { created_at: 'desc' },
        });
        for (const transfer of sent) {
          const before = Number(transfer.reversed_minor);
          const after = Math.min(Number(transfer.amount_minor), before + rest);
          if (after <= before) continue;
          const { id, creator_id, currency } = transfer;
          const amount = after - before;
          const key = `reversal/${id}/${after}`;
          await payments.reverse({
            transfer: transfer.stripe_transfer_id!,
            amount: Math.max(1, settled(after, transfer.payments!) - settled(before, transfer.payments!)),
            key,
          });
          await tx.transfers.update({
            where: { id },
            data: {
              reversed_minor: after,
              ...(after === Number(transfer.amount_minor) && { status: 'reversed' }),
            },
          });
          await tx.ledger_transactions.create({
            data: {
              kind: 'transfer_reversal',
              payment_id,
              source_key: key,
              ledger_entries: {
                create: [
                  { creator_id, account: 'creator_balance', currency, amount_minor: -amount },
                  { creator_id, account: 'creator_transferred', currency, amount_minor: amount },
                ],
              },
            },
          });
          rest -= amount;
        }
      }, CALL);
    } catch (err) {
      // Meist fehlt auf dem Konto des Creators das Geld; mit dem nächsten Verkauf ist es wieder da.
      report(err, payment_id);
      await db.transfers.updateMany({
        where: { payment_id, status: 'sent' },
        data: { release_at: new Date(Date.now() + HOUR) },
      });
    }
  }
}
