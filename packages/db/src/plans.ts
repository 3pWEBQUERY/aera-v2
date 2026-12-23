import type { creator_plans, DbLike } from './index';
import { GRACE_MS, type SubscriptionState } from './purchases';
import type { DisputeState } from './refunds';

/*
 * Tarif eines Creators (S-7). Ohne laufende Zeile gilt Standard. Pro ist ein Abo bei Stripe, das der Creator der
 * Plattform bezahlt; es steht darum weder in `subscriptions` noch in `payments`, die beide Fans gehören.
 */

/** Worüber der Creator eine E-Mail erhält. */
export type PlanChange = 'started' | 'payment_failed' | 'ended';

export const currentPlan = (db: DbLike, creator_id: string) =>
  db.creator_plans.findFirst({ where: { creator_id, ended_at: null } });

/** Bis dahin bleibt Pro nach einer gescheiterten Abbuchung bestehen, so wie bei Mitgliedschaften (AN-5). */
export const graceEnd = (row: creator_plans) =>
  row.status === 'past_due' && row.current_period_start
    ? new Date(row.current_period_start.getTime() + GRACE_MS)
    : null;

/** Übernimmt den Stand des Abos von Stripe. Die erste Zahlung legt die Zeile an. */
export async function syncPlan(
  tx: DbLike,
  creator_id: string,
  now: SubscriptionState,
  payment_method_id?: string,
): Promise<{ id: string; change: PlanChange | null } | null> {
  await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
  const { stripeId: stripe_subscription_id, status } = now;
  if (status === 'incomplete') return null;
  const before = await tx.creator_plans.findUnique({ where: { stripe_subscription_id } });
  if (!before) {
    await tx.creators.update({ where: { id: creator_id }, data: { plan_checkout_session_id: null } });
    // Ein nie bezahlter Anlauf; danach darf ein neuer beginnen.
    if (status === 'canceled') return null;
  }
  const data = {
    status,
    current_period_start: now.periodStart,
    current_period_end: now.periodEnd,
    cancel_at_period_end: now.cancelAtPeriodEnd,
    ended_at: status === 'canceled' ? (before?.ended_at ?? now.endedAt ?? new Date()) : null,
    ...(payment_method_id && { payment_method_id }),
  };
  if (!before) {
    const { id } = await tx.creator_plans.create({
      data: { creator_id, plan_code: 'pro', stripe_subscription_id, started_at: now.periodStart, ...data },
    });
    return { id, change: 'started' };
  }
  await tx.creator_plans.update({ where: { id: before.id }, data });
  const change =
    status === 'past_due' && before.status !== 'past_due'
      ? 'payment_failed'
      : status === 'canceled' && !before.ended_at
        ? 'ended'
        : null;
  return { id: before.id, change };
}

/** Pro-Tarife, deren Frist nach einer gescheiterten Abbuchung um ist. */
export const unpaidPlans = (db: DbLike, now = new Date()) =>
  db.creator_plans.findMany({
    where: {
      ended_at: null,
      status: 'past_due',
      current_period_start: { lt: new Date(now.getTime() - GRACE_MS) },
    },
    take: 50,
  });

/*
 * Einnahmen aus Pro im Kontobuch (A-8). Sie stehen ohne Creator da, denn in seine Abrechnung gehört nur, was er
 * verkauft. Darum fehlt auch `payment_id`; die Belastung steht im Schlüssel.
 */
async function bookRevenue(
  tx: DbLike,
  input: {
    kind: 'payment' | 'refund' | 'dispute' | 'dispute_won';
    key: string;
    currency: string;
    /** Negativ, wenn das Geld an den Creator zurückgeht. */
    amount: number;
  },
) {
  const { kind, key: source_key, currency, amount } = input;
  if (!amount || (await tx.ledger_transactions.count({ where: { source_key } }))) return;
  await tx.ledger_transactions.create({
    data: {
      kind,
      source_key,
      ledger_entries: {
        create: [
          { account: 'gross', currency, amount_minor: amount },
          { account: 'platform_fee', currency, amount_minor: -amount },
        ],
      },
    },
  });
}

const paymentKey = (charge: string) => `plan/${charge}`;

/** Bucht eine bezahlte Rechnung für Pro. Andere Abos lässt sie aus. */
export async function bookPlanPayment(
  tx: DbLike,
  stripe_subscription_id: string,
  charge: { id: string; amount: number; currency: string },
) {
  if (!(await tx.creator_plans.count({ where: { stripe_subscription_id } }))) return;
  await bookRevenue(tx, { ...charge, kind: 'payment', key: paymentKey(charge.id) });
}

/** Währung einer gebuchten Zahlung für Pro, sonst null. Zwei Ereignisse dazu buchen nacheinander. */
async function planCurrency(tx: DbLike, charge: string | null) {
  if (!charge) return null;
  const source_key = paymentKey(charge);
  await tx.$queryRaw`select id from ledger_transactions where source_key = ${source_key} for update`;
  const booked = await tx.ledger_transactions.findUnique({
    where: { source_key },
    include: { ledger_entries: { take: 1 } },
  });
  return booked?.ledger_entries[0]?.currency ?? null;
}
const isBooked = async (tx: DbLike, source_key: string) =>
  (await tx.ledger_transactions.count({ where: { source_key } })) > 0;

/** Erstattung einer Zahlung für Pro, ausgelöst im Dashboard von Stripe. */
export async function bookPlanRefund(
  tx: DbLike,
  now: {
    stripeId: string;
    charge: string | null;
    amount: number;
    status: 'pending' | 'succeeded' | 'failed';
  },
) {
  const currency = await planCurrency(tx, now.charge);
  if (!currency) return;
  const key = `plan/refund/${now.stripeId}`;
  if (now.status !== 'failed') await bookRevenue(tx, { kind: 'refund', key, currency, amount: -now.amount });
  else if (await isBooked(tx, key))
    await bookRevenue(tx, { kind: 'refund', key: `${key}/failed`, currency, amount: now.amount });
}

/** Rückbuchung einer Zahlung für Pro. */
export async function bookPlanDispute(
  tx: DbLike,
  now: Pick<DisputeState, 'stripeId' | 'amount' | 'status' | 'withdrawn'> & { charge: string | null },
) {
  const currency = await planCurrency(tx, now.charge);
  if (!currency) return;
  const key = `plan/dispute/${now.stripeId}`;
  if (now.withdrawn) await bookRevenue(tx, { kind: 'dispute', key, currency, amount: -now.amount });
  else if (now.status === 'won' && (await isBooked(tx, key)))
    await bookRevenue(tx, { kind: 'dispute_won', key: `${key}/won`, currency, amount: now.amount });
}
