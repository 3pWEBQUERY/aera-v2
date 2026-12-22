import type { Db } from '@aera/db';
import { bookPayment } from '@aera/db/purchases';
import type { Payments } from './payments';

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
      payments: { status: 'succeeded' },
      creators: {
        status: { not: 'suspended' },
        review_status: 'approved',
        payouts_held_at: null,
        payout_accounts: { payouts_enabled: true },
      },
    },
    include: { payments: true, creators: { include: { payout_accounts: true } } },
    orderBy: { release_at: 'asc' },
    take: BATCH,
  });
  for (const transfer of due) {
    const { id, creator_id, currency, payments: payment } = transfer;
    const amount = Number(transfer.amount_minor);
    try {
      // Stripe überweist in der Währung, in der es die Zahlung abgerechnet hat.
      const stripeId = await payments.transfer({
        transferId: id,
        amount: Math.max(1, Math.floor(amount * Number(payment!.settlement_rate))),
        currency: payment!.settlement_currency!,
        account: transfer.creators.payout_accounts!.stripe_account_id,
        charge: payment!.stripe_charge_id!,
      });
      await db.$transaction([
        db.transfers.update({ where: { id }, data: { status: 'sent', stripe_transfer_id: stripeId } }),
        db.ledger_transactions.create({
          data: {
            kind: 'transfer',
            payment_id: payment!.id,
            source_key: `transfer/${stripeId}`,
            ledger_entries: {
              create: [
                { creator_id, account: 'creator_balance', currency, amount_minor: amount },
                { creator_id, account: 'creator_transferred', currency, amount_minor: -amount },
              ],
            },
          },
        }),
      ]);
    } catch (err) {
      report(err, id);
      await db.transfers.updateMany({
        where: { id, status: 'scheduled' },
        data: { release_at: new Date(Date.now() + HOUR) },
      });
    }
  }
}
