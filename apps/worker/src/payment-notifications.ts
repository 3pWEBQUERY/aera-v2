import { callEmailJob, planEmailJob, requestEmailJob, rowJob, sessionEmailJob } from '@aera/core/queues';
import { Prisma, type DbLike } from '@aera/db';
import { z } from 'zod';
import type { EventDeps } from './stripe-event';

// Nur Referenzen speichern. Inhalt und Empfänger ermitteln die Versandaufträge wie bisher.
const notification = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('receipt'), job: rowJob }),
  z.object({ kind: z.literal('plan'), job: planEmailJob }),
  z.object({ kind: z.literal('request'), job: requestEmailJob }),
  z.object({ kind: z.literal('call'), job: callEmailJob }),
  z.object({ kind: z.literal('session'), job: sessionEmailJob }),
  z.object({ kind: z.literal('message'), job: rowJob }),
  z.object({ kind: z.literal('community'), job: z.array(rowJob.extend({ user_id: z.uuid() })) }),
]);
export type PaymentNotification = z.infer<typeof notification>;

/** Teil der Buchung. Jeder Empfänger eines Termins bekommt einen eigenen, wiederholbaren Auftrag. */
export async function saveNotifications(tx: DbLike, items: PaymentNotification[]) {
  if (!items.length) return [];
  const rows = await tx.payment_notifications.createManyAndReturn({
    data: items.map((item) => ({ payload: notification.parse(item) })),
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

function enqueue(deps: EventDeps, id: string, item: PaymentNotification) {
  switch (item.kind) {
    case 'receipt':
      return deps.sendReceipt(item.job, id);
    case 'plan':
      return deps.sendPlanEmail(item.job, id);
    case 'request':
      return deps.sendRequestEmail(item.job, id);
    case 'call':
      return deps.sendCallEmail(item.job, id);
    case 'session':
      return deps.sendSessionEmail(item.job, id);
    case 'message':
      return deps.tellMessage(item.job, id);
    case 'community':
      return deps.tellCommunity(item.job, id);
  }
}

/**
 * Nach dem Commit sofort, nach Absturz oder Redis-Ausfall erneut beim nächsten Abrechnungslauf.
 * Die befristete Reservierung endet auch nach einem Prozessabbruch. Keine Netzaufrufe unter DB-Sperre.
 */
export async function deliverNotifications(deps: EventDeps, ids?: string[]) {
  if (ids && !ids.length) return;
  const rows = await deps.db.$queryRaw<{ id: string; payload: unknown }[]>`
    update payment_notifications n set attempts = attempts + 1,
      next_attempt_at = now() + interval '1 minute' * least(30, 1 << least(attempts, 5))
    where n.id in (
      select id from payment_notifications where next_attempt_at <= now()
      ${ids ? Prisma.sql`and id in (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty}
      order by next_attempt_at, id limit 100 for update skip locked
    ) returning n.id, n.payload`;
  for (const { id, payload } of rows) {
    try {
      await enqueue(deps, id, notification.parse(payload));
      await deps.db.payment_notifications.deleteMany({ where: { id } });
    } catch (err) {
      deps.reportNotification?.(err, id);
    }
  }
}
