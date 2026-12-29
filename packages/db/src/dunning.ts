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
  end: (due: { subscription: string; invoice: string }) => Promise<void>,
  report: (err: unknown, id: string) => void,
  now = new Date(),
) {
  const cutoff = new Date(now.getTime() - RETRY_MS);
  const due = await db.dunning_cases.findMany({
    where: {
      status: 'open',
      opened_at: { lte: cutoff },
      subscriptions: { status: 'past_due', stripe_subscription_id: { not: null } },
    },
    select: { id: true, subscriptions: { select: { stripe_subscription_id: true } } },
    orderBy: { opened_at: 'asc' },
    take: BATCH,
  });
  for (const { id, subscriptions: row } of due) {
    const subscription = row.stripe_subscription_id;
    if (!subscription) continue;
    try {
      await db.$transaction(
        async (tx) => {
          // Dieselbe Sperre wie beim Webhook. Hat schon jemand die Zahlung in Arbeit, wartet der Fall bis zum nächsten Lauf.
          const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
          select pg_try_advisory_xact_lock(hashtextextended(${subscription}, 0)) as acquired`;
          if (!lock?.acquired) return;
          const [latest] = await tx.$queryRaw<{ invoice: string }[]>`
          select d.stripe_invoice_id as invoice
          from subscriptions s join dunning_cases d on d.subscription_id = s.id
          where d.id = ${id}::uuid and d.status = 'open' and d.opened_at <= ${cutoff}
            and s.stripe_subscription_id = ${subscription} and s.status = 'past_due'
          for update of s, d skip locked`;
          if (latest) await end({ subscription, invoice: latest.invoice });
        },
        { timeout: 45_000 },
      );
    } catch (err) {
      report(err, id);
    }
  }
}
