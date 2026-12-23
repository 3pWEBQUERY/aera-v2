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
  return row;
}

/** Sofortiger Wechsel auf einen anderen Preis. */
export async function switchPrice(tx: DbLike, id: string, priceId: string) {
  await applyPrice(tx, id, priceId);
  return updateMembership(tx, id, {});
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
