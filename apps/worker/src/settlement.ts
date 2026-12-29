import { fromLocal, toLocal } from '@aera/core/time';
import type { Db, DbLike } from '@aera/db';
import { bookPayment } from '@aera/db/purchases';
import { applyRefund, creatorOwes } from '@aera/db/refunds';
import { RefundRefused, type Payments } from './payments';

const BATCH = 50;
const HOUR = 3600_000;
const ZONE = 'Europe/Zurich';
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

const monthStart = (at: Date) => fromLocal(`${toLocal(at, ZONE).day.slice(0, 7)}-01`, '00:00', ZONE);

/**
 * Merkt am Monatsanfang vor, was Creator im Vormonat mit dem Werben verdient haben (W-2), je Creator und Währung eine
 * Überweisung. Konnte sie einmal nicht hinaus, enthält die nächste alles Offene. Erstattungen kürzen den Anteil, auch
 * wenn er schon überwiesen ist: Dann fällt der nächste kleiner aus.
 */
export async function planReferralShares(db: Db, now = new Date()) {
  const month = monthStart(now);
  await db.$transaction(async (tx) => {
    // Zwei Worker dürfen denselben Monat nicht zweimal vormerken.
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext('referral_shares'))`;
    await tx.$executeRaw`
      insert into transfers (creator_id, kind, currency, amount_minor, release_at, created_at)
      select creator_id, 'referral_share', currency, due, ${now}, ${now}
      from (
        select e.creator_id, e.currency,
          least(
            -coalesce(sum(e.amount_minor) filter (where l.created_at < ${month} or l.kind = 'transfer'), 0),
            -sum(e.amount_minor)
          ) - (select coalesce(sum(t.amount_minor), 0) from transfers t where t.creator_id = e.creator_id
            and t.currency = e.currency and t.kind = 'referral_share' and t.status = 'scheduled') as due
        from ledger_entries e
        join ledger_transactions l on l.id = e.transaction_id
        join creators c on c.id = e.creator_id
        join payout_accounts a on a.creator_id = c.id
        where e.account = 'referral_share' and c.status not in ('suspended', 'deleted')
          and c.review_status = 'approved' and c.payouts_held_at is null and a.payouts_enabled
          and not exists (select 1 from transfers t where t.creator_id = e.creator_id and t.currency = e.currency
            and t.kind = 'referral_share' and t.created_at >= ${month})
        group by e.creator_id, e.currency
      ) shares
      where due > 0`;
  });
}

/**
 * Währung und Kurs für einen Werbeanteil. Er stammt aus vielen Zahlungen; es gilt ihr Durchschnitt seit der vorigen
 * Überweisung, gewichtet nach Betrag. Das Ergebnis bleibt bei jedem Versuch gleich, wie Stripe es verlangt.
 */
async function referralRate(
  tx: DbLike,
  transfer: { creator_id: string; currency: string; created_at: Date },
) {
  const { creator_id, currency, created_at } = transfer;
  const before = await tx.transfers.findFirst({
    where: { creator_id, currency, kind: 'referral_share', created_at: { lt: created_at } },
    orderBy: { created_at: 'desc' },
  });
  const [row] = await tx.$queryRaw<{ settlement_currency: string; settlement_rate: number }[]>`
    select p.settlement_currency,
      (sum(abs(e.amount_minor) * p.settlement_rate) / sum(abs(e.amount_minor)))::float8 as settlement_rate
    from ledger_entries e
    join ledger_transactions l on l.id = e.transaction_id
    join payments p on p.id = l.payment_id
    where e.account = 'referral_share' and e.creator_id = ${creator_id}::uuid and e.currency = ${currency}
      and l.created_at >= ${before ? monthStart(before.created_at) : new Date(0)} and l.created_at < ${monthStart(created_at)}
    group by 1 order by sum(abs(e.amount_minor)) desc limit 1`;
  return row!;
}

/**
 * Überweist fällige Anteile an die Creator. Geld fliesst nur auf ein aktives Auszahlungskonto, nach der ersten Prüfung
 * der Seite (A-1) und solange niemand die Auszahlung angehalten hat.
 */
export async function sendTransfers(db: Db, payments: Payments, report: Report) {
  const due = await db.transfers.findMany({
    where: {
      status: 'scheduled',
      release_at: { lte: new Date() },
      creators: {
        status: { notIn: ['suspended', 'deleted'] },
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
        if (payment_id) await lock(tx, payment_id);
        await tx.$queryRaw`select id from transfers where id = ${id}::uuid for update`;
        const transfer = await tx.transfers.findFirst({
          where: { id, status: 'scheduled', release_at: { lte: new Date() } },
          include: { payments: true },
        });
        if (!transfer) return;
        const { creator_id, currency } = transfer;
        const payment = transfer.payments;
        const rate = payment ?? (await referralRate(tx, transfer));
        const amount = Number(transfer.amount_minor);
        const again =
          payment &&
          (await tx.transfers.count({
            where: { payment_id, creator_id, stripe_transfer_id: { not: null } },
          }));
        // Die Vorauswahl kann veraltet sein. Jede Freigabe gilt für genau einen Auftrag. Ändert sich die
        // Sperre oder das Auszahlungskonto gerade, bleibt die Überweisung für den nächsten Lauf vorgemerkt.
        const [destination] = await tx.$queryRaw<{ stripe_account_id: string }[]>`
          select a.stripe_account_id from creators c join payout_accounts a on a.creator_id = c.id
          where c.id = ${creator_id}::uuid and c.status not in ('suspended', 'deleted')
            and c.review_status = 'approved' and c.payouts_held_at is null and a.payouts_enabled
          for share of c, a skip locked`;
        if (!destination) return;
        const stripeId = await payments.transfer({
          transferId: id,
          amount: Math.max(1, settled(amount, rate)),
          currency: rate.settlement_currency!,
          account: destination.stripe_account_id,
          // Ein Werbeanteil gehört zu keiner einzelnen Zahlung und braucht verfügbares Guthaben der Plattform.
          charge: !payment || again ? undefined : payment.stripe_charge_id!,
        });
        await tx.transfers.update({ where: { id }, data: { status: 'sent', stripe_transfer_id: stripeId } });
        await tx.ledger_transactions.create({
          data: {
            kind: 'transfer',
            payment_id,
            source_key: `transfer/${stripeId}`,
            ledger_entries: {
              create: [
                {
                  creator_id,
                  account: payment ? 'creator_balance' : 'referral_share',
                  currency,
                  amount_minor: amount,
                },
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
  const open = await db.$queryRaw<{ payment_id: string; creator_id: string }[]>`
    select t.payment_id, e.creator_id
    from ledger_entries e
    join ledger_transactions t on t.id = e.transaction_id
    where e.account = 'creator_balance' and exists (
      select 1 from transfers s
      where s.payment_id = t.payment_id and s.creator_id = e.creator_id and s.status = 'sent' and s.release_at <= now()
    )
    group by t.payment_id, e.creator_id
    having sum(e.amount_minor) > 0
    limit ${BATCH}`;
  for (const { payment_id, creator_id } of open) {
    try {
      await db.$transaction(async (tx) => {
        await lock(tx, payment_id);
        let rest = await creatorOwes(tx, payment_id, creator_id);
        const sent = await tx.transfers.findMany({
          where: { payment_id, creator_id, status: 'sent' },
          include: { payments: true },
          orderBy: { created_at: 'desc' },
        });
        for (const transfer of sent) {
          const before = Number(transfer.reversed_minor);
          const after = Math.min(Number(transfer.amount_minor), before + rest);
          if (after <= before) continue;
          const { id, currency } = transfer;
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
        where: { payment_id, creator_id, status: 'sent' },
        data: { release_at: new Date(Date.now() + HOUR) },
      });
    }
  }
}
