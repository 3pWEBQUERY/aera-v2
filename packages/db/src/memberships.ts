import { triggerMembership } from './automations';
import type { Db, DbLike, Prisma, subscriptions } from './index';
import { alignAccess, applyPrice } from './purchases';

/*
 * Was Mitglieder selbst ändern: pausieren, wechseln, kündigen. Die API spricht zuerst mit Stripe und hält den neuen
 * Stand dann hier fest; das spätere Ereignis von Stripe bestätigt ihn nur noch.
 */

type EventType =
  'paused' | 'resumed' | 'cancel_scheduled' | 'cancel_reverted' | 'canceled' | 'retention_accepted';

/** Hält eine Änderung samt Ereignis fest und richtet den Zugang danach. */
export async function updateMembership(
  tx: DbLike,
  id: string,
  data: Prisma.subscriptionsUncheckedUpdateInput,
  type?: EventType,
): Promise<subscriptions> {
  const row = await tx.subscriptions.update({ where: { id }, data });
  if (type) {
    await tx.subscription_events.create({
      data: { creator_id: row.creator_id, subscription_id: id, type },
    });
  }
  await alignAccess(tx, row);
  if (type === 'cancel_scheduled') await triggerMembership(tx, row, 'member_canceling');
  if (data.status === 'canceled') await triggerMembership(tx, row, 'member_ended');
  return row;
}

/** Sofortiger Wechsel auf einen anderen Preis. */
export async function switchPrice(tx: DbLike, id: string, priceId: string) {
  await applyPrice(tx, id, priceId);
  return updateMembership(tx, id, {});
}

/**
 * Macht eine Zahlungsart zum Standard ihrer Währung. Sie gilt für alle Mitgliedschaften in dieser Währung (F-3, B-1)
 * und für den eigenen Pro-Tarif. Das Ergebnis nennt sie, damit auch Stripe umgestellt wird; `open` steht für eine gescheiterte Abbuchung.
 */
export async function adoptMethod(tx: DbLike, methodId: string) {
  const { user_id, currency } = await tx.payment_methods.findUniqueOrThrow({ where: { id: methodId } });
  await tx.$queryRaw`select id from users where id = ${user_id}::uuid for update`;
  await tx.payment_methods.updateMany({
    where: { user_id, currency, is_default: true, id: { not: methodId } },
    data: { is_default: false },
  });
  const method = await tx.payment_methods.update({ where: { id: methodId }, data: { is_default: true } });
  const rows = await tx.subscriptions.findMany({
    where: {
      user_id,
      currency,
      status: { in: ['active', 'past_due', 'paused'] },
      stripe_subscription_id: { not: null },
    },
  });
  await tx.subscriptions.updateMany({
    where: { id: { in: rows.map((row) => row.id) } },
    data: { payment_method_id: methodId },
  });
  const plans = await tx.creator_plans.findMany({
    where: {
      creators: { owner_user_id: user_id },
      plans: { currency },
      ended_at: null,
      stripe_subscription_id: { not: null },
    },
  });
  await tx.creator_plans.updateMany({
    where: { id: { in: plans.map((row) => row.id) } },
    data: { payment_method_id: methodId },
  });
  return {
    method,
    memberships: [...rows, ...plans].map((row) => ({
      stripeId: row.stripe_subscription_id!,
      open: row.status === 'past_due',
    })),
  };
}

/** Beendet abgelaufene Pausen. Bei Stripe ist nichts zu tun: Die nächste Abbuchung ist dort schon verschoben. */
export async function resumeMemberships(db: Db) {
  const due = await db.subscriptions.findMany({
    where: { status: 'paused', resumes_at: { lte: new Date() } },
    select: { id: true },
    take: 200,
  });
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from subscriptions where id = ${id}::uuid for update`;
      const row = await tx.subscriptions.findUniqueOrThrow({ where: { id } });
      if (row.status !== 'paused' || row.resumes_at! > new Date()) return;
      await updateMembership(tx, id, { status: 'active', paused_at: null, resumes_at: null }, 'resumed');
    });
  }
}
