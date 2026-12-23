import type { creator_plans, DbLike } from './index';
import { GRACE_MS, type SubscriptionState } from './purchases';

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
