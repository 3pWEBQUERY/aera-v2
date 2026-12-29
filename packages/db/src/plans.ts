import { PLANS, toPlan, type PlanCode } from '@aera/core/flags';
import type { creator_plans, DbLike } from './index';
import { GRACE_MS, type SubscriptionState } from './purchases';
import type { DisputeState } from './refunds';

/*
 * Tarif eines Creators (S-7). Ohne laufende Zeile gilt Standard. Die anderen sind ein Abo bei Stripe, das der
 * Creator der Plattform bezahlt; es steht darum weder in `subscriptions` noch in `payments`, die beide Fans gehören.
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

/** Kennung des Preises bei Stripe. Daran erkennt der Worker, welcher Tarif bezahlt ist. */
export const planPriceId = (code: PlanCode, currency: string, amount: number) =>
  `plan_${code}_${currency}_${amount}`;
const planOf = (priceId: string | null | undefined) =>
  PLANS.find((code) => priceId?.startsWith(`plan_${code}_`)) ?? null;

/** Auch nach mehreren Wechseln zählt der Tarif, der zum Zahlungszeitpunkt galt. */
export async function planAt(db: DbLike, row: creator_plans | null, at: Date): Promise<PlanCode> {
  if (!row?.plan_since || at >= row.plan_since) return toPlan(row?.plan_code);
  const previous = await db.creator_plan_history.findFirst({
    where: { creator_plan_id: row.id, valid_until: { gt: at } },
    orderBy: { valid_until: 'asc' },
  });
  return toPlan(previous?.plan_code ?? row.previous_plan_code ?? row.plan_code);
}

/** Felder für den Wechsel einer laufenden Zeile. */
export const switched = (row: creator_plans, plan_code: PlanCode, plan_since: Date) => ({
  plan_code,
  previous_plan_code: row.plan_code,
  plan_since,
  pending_plan_code: null,
});

/** Reihenfolge beim Umwandeln eines Videos; die kleinere Zahl kommt zuerst. */
export async function videoPriority(db: DbLike, mediaId: string) {
  const first = await db.creator_plans.count({
    where: {
      ended_at: null,
      plans: { priority_video: true },
      creators: { media_assets_media_assets_creator_idTocreators: { some: { id: mediaId } } },
    },
  });
  return first ? 1 : 2;
}

/** Übernimmt den Stand des Abos von Stripe. Die erste Zahlung legt die Zeile an. */
export async function syncPlan(
  tx: DbLike,
  creator_id: string,
  now: SubscriptionState,
  payment_method_id?: string,
  paidInvoice = false,
): Promise<{ id: string; change: PlanChange | null } | null> {
  await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
  const { stripeId: stripe_subscription_id, status } = now;
  if (status === 'incomplete') return null;
  const before = await tx.creator_plans.findUnique({ where: { stripe_subscription_id } });
  if (!before) {
    await tx.creators.update({
      where: { id: creator_id },
      data: { plan_checkout_session_id: null, plan_checkout_code: null },
    });
    // Ein nie bezahlter Anlauf; danach darf ein neuer beginnen.
    if (status === 'canceled' && !paidInvoice) return null;
  }
  const data = {
    status,
    current_period_start: now.periodStart,
    current_period_end: now.periodEnd,
    cancel_at_period_end: now.cancelAtPeriodEnd,
    ended_at: status === 'canceled' ? (before?.ended_at ?? now.endedAt ?? new Date()) : null,
    ...(payment_method_id && { payment_method_id }),
  };
  const paid = planOf(now.priceId);
  if (!before) {
    const { id } = await tx.creator_plans.create({
      data: {
        creator_id,
        plan_code: paid ?? 'pro',
        stripe_subscription_id,
        started_at: now.periodStart,
        ...data,
      },
    });
    // Eine nachträglich gemeldete Rechnung braucht auch nach der Kündigung eine historische Zuordnung.
    return { id, change: status === 'canceled' ? null : 'started' };
  }
  // Ein Wechsel nach unten gilt ab der neuen Zeit; bei Stripe steht der tiefere Preis schon vorher.
  const renewed = before.current_period_end && now.periodEnd > before.current_period_end;
  const next = before.pending_plan_code ? (renewed ? toPlan(before.pending_plan_code) : null) : paid;
  const moved = status !== 'canceled' && next && next !== before.plan_code;
  await tx.creator_plans.update({
    where: { id: before.id },
    data: { ...data, ...(moved && switched(before, next, renewed ? now.periodStart : new Date())) },
  });
  const change =
    status === 'past_due' && before.status !== 'past_due'
      ? 'payment_failed'
      : status === 'canceled' && !before.ended_at
        ? 'ended'
        : moved
          ? 'started'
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
 * verkauft. Darum fehlt auch `payment_id`; die Belastung steht im Schlüssel. Wer bezahlt hat, steht in `plan_payments`.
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
  if (!amount || (await isBooked(tx, source_key))) return false;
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
  return true;
}

const paymentKey = (charge: string) => `plan/${charge}`;
/** Belastung bei Stripe zu einer gebuchten Zahlung. */
export const planCharge = (source_key: string) => source_key.slice(paymentKey('').length);

/** Bucht eine bezahlte Rechnung für Pro. Andere Abos lässt sie aus. */
export async function bookPlanPayment(
  tx: DbLike,
  stripe_subscription_id: string,
  charge: { id: string; amount: number; currency: string; paidAt: Date },
) {
  const plan = await tx.creator_plans.findUnique({ where: { stripe_subscription_id } });
  if (!plan || !charge.amount) return;
  const source_key = paymentKey(charge.id);
  await bookRevenue(tx, { ...charge, kind: 'payment', key: source_key });
  const { id } = await tx.ledger_transactions.findUniqueOrThrow({ where: { source_key } });
  // Stripe nennt nur ganze Sekunden; ohne Spielraum läge die Zahlung vor dem Wechsel, den sie bezahlt.
  const plan_code = await planAt(tx, plan, new Date(charge.paidAt.getTime() + 1000));
  await tx.plan_payments.createMany({
    data: { id, creator_id: plan.creator_id, plan_code, paid_at: charge.paidAt },
    skipDuplicates: true,
  });
}

/** Gebuchte Zahlung für Pro, sonst null. Zwei Ereignisse dazu buchen nacheinander. */
async function bookedPlan(tx: DbLike, charge: string | null) {
  if (!charge) return null;
  const source_key = paymentKey(charge);
  await tx.$queryRaw`select id from ledger_transactions where source_key = ${source_key} for update`;
  const booked = await tx.ledger_transactions.findUnique({
    where: { source_key },
    include: { ledger_entries: { take: 1 } },
  });
  const currency = booked?.ledger_entries[0]?.currency;
  return booked && currency ? { id: booked.id, currency } : null;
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
  const paid = await bookedPlan(tx, now.charge);
  if (!paid) return false;
  const { currency } = paid;
  const key = `plan/refund/${now.stripeId}`;
  let refunded = 0;
  if (now.status !== 'failed') {
    if (await bookRevenue(tx, { kind: 'refund', key, currency, amount: -now.amount })) refunded = now.amount;
  } else if (await isBooked(tx, key)) {
    const back = { kind: 'refund', key: `${key}/failed`, currency, amount: now.amount } as const;
    if (await bookRevenue(tx, back)) refunded = -now.amount;
  }
  await tx.plan_payments.updateMany({
    where: { id: paid.id },
    data: { refunded_minor: { increment: refunded } },
  });
  return true;
}

/** Rückbuchung einer Zahlung für Pro. */
export async function bookPlanDispute(
  tx: DbLike,
  now: Pick<DisputeState, 'stripeId' | 'amount' | 'status' | 'withdrawn'> & { charge: string | null },
) {
  const paid = await bookedPlan(tx, now.charge);
  if (!paid) return false;
  const { currency } = paid;
  const key = `plan/dispute/${now.stripeId}`;
  let disputed = 0;
  if (now.withdrawn) {
    if (await bookRevenue(tx, { kind: 'dispute', key, currency, amount: -now.amount })) disputed = now.amount;
  } else if (now.status === 'won' && (await isBooked(tx, key))) {
    const back = { kind: 'dispute_won', key: `${key}/won`, currency, amount: now.amount } as const;
    if (await bookRevenue(tx, back)) disputed = -now.amount;
  }
  await tx.plan_payments.updateMany({
    where: { id: paid.id },
    data: { disputed_minor: { increment: disputed } },
  });
  return true;
}
