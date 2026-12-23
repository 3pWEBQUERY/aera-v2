import type { Db, DbLike, dunning_cases, subscriptions } from './index';
import { GRACE_MS } from './purchases';

/*
 * Zahlungsrettung (B-1, AN-5). Stripe versucht die Abbuchung mehrmals; hier steht, wie weit es ist, wann der Fan eine
 * E-Mail bekommt und wann die Mitgliedschaft endet.
 */

const DAY = 24 * 3600_000;
/** So lange laufen die Versuche nach der ersten gescheiterten Abbuchung, dann endet die Mitgliedschaft (AN-5). */
export const RETRY_MS = 21 * DAY;
/** So lange vor dem Ende der Karenz geht die Erinnerung hinaus. */
const REMINDER_MS = 2 * DAY;
const BATCH = 100;

export interface MissedInvoice {
  id: string;
  attempts: number;
  /** Fehlt, wenn Stripe es nicht nochmals versucht. */
  nextAttemptAt: Date | null;
}

/** Hält eine gescheiterte Abbuchung fest. Ein weiterer Versuch zur selben Rechnung ändert nur den Stand. */
export async function openDunning(tx: DbLike, row: subscriptions, invoice: MissedInvoice) {
  const state = { attempts: Math.max(1, invoice.attempts), next_attempt_at: invoice.nextAttemptAt };
  await tx.dunning_cases.upsert({
    where: { stripe_invoice_id: invoice.id },
    create: {
      ...state,
      creator_id: row.creator_id,
      subscription_id: row.id,
      stripe_invoice_id: invoice.id,
      grace_ends_at: new Date(row.current_period_start!.getTime() + GRACE_MS),
    },
    update: state,
  });
}

/** Ob zu dieser Rechnung schon eine Abbuchung gescheitert ist. Dann gilt die Zahlung als gerettet (ST-3). */
export const wasMissed = async (tx: DbLike, invoiceId: string) =>
  (await tx.dunning_cases.count({ where: { stripe_invoice_id: invoiceId } })) > 0;

type Notice = 1 | 2 | 3;
/** Welche E-Mail jetzt gilt: gescheitert, bald ohne Zugang, ohne Zugang. */
export const dunningNotice = ({ grace_ends_at }: Pick<dunning_cases, 'grace_ends_at'>, now = Date.now()) => {
  const left = grace_ends_at.getTime() - now;
  return (left <= 0 ? 3 : left <= REMINDER_MS ? 2 : 1) satisfies Notice;
};

/** Reiht fällige E-Mails ein. War der Worker weg, geht nur die neuste hinaus. */
export async function queueDunning(
  db: Db,
  queue: (job: { id: string; notice: Notice }) => Promise<unknown>,
  now = new Date(),
) {
  const soon = new Date(now.getTime() + REMINDER_MS);
  const due = await db.dunning_cases.findMany({
    where: {
      status: 'open',
      OR: [
        { notices_sent: 0 },
        { notices_sent: 1, grace_ends_at: { lte: soon } },
        { notices_sent: 2, grace_ends_at: { lte: now } },
      ],
    },
    orderBy: { opened_at: 'asc' },
    take: BATCH,
  });
  for (const row of due) {
    const notice = dunningNotice(row, now.getTime());
    await queue({ id: row.id, notice });
    await db.dunning_cases.update({ where: { id: row.id }, data: { notices_sent: notice } });
  }
}

/** Beendet Mitgliedschaften, deren Abbuchung auch nach allen Versuchen offen ist. */
export async function endUnpaid(
  db: Db,
  end: (stripeId: string) => Promise<unknown>,
  report: (err: unknown, id: string) => void,
  now = new Date(),
) {
  const due = await db.dunning_cases.findMany({
    where: { status: 'open', opened_at: { lte: new Date(now.getTime() - RETRY_MS) } },
    include: { subscriptions: true },
    orderBy: { opened_at: 'asc' },
    take: BATCH,
  });
  for (const { id, subscriptions: row } of due) {
    // Den neuen Stand meldet Stripe mit einem Ereignis; bis dahin schadet ein zweiter Anlauf nicht.
    await end(row.stripe_subscription_id!).catch((err) => report(err, id));
  }
}
