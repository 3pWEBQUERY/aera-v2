import type { Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { tellAdmins } from './admins';
import type { EmailDeps } from './email';

const MINUTE = 60_000;
const DAY = 24 * 3600_000;
/** So lange darf ein Ereignis von Stripe warten. Einzelne Fehler heilt der Worker in dieser Zeit selbst. */
const BACKLOG_MS = 15 * MINUTE;
/** Darunter sagt ein Anteil nichts aus. */
const MIN_ATTEMPTS = 10;
const FAILURE_SHARE = 0.3;
/** Derselbe Alarm kommt frühestens nach sechs Stunden wieder. */
export const ALARM_PAUSE_SECONDS = 6 * 3600;

export type Alarm =
  | { kind: 'webhook_backlog'; waiting: number }
  | { kind: 'payment_failures'; failed: number; attempts: number };

/**
 * Sucht nach Rückstau bei den Ereignissen von Stripe und nach einer Fehlerquote bei Zahlungen, die in den letzten 24
 * Stunden hoch und mindestens doppelt so gross ist wie in der Woche davor.
 */
export async function findAlarms(db: Db, now = new Date()): Promise<Alarm[]> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const waiting = await db.webhook_events.count({
    where: {
      provider: 'stripe',
      status: { not: 'processed' },
      received_at: { lt: ago(BACKLOG_MS) },
      // Fremde Belastungen bleiben zuordenbar, sollen aber nicht auf Dauer alle sechs Stunden alarmieren.
      OR: [{ waiting_charge_id: null }, { received_at: { gt: ago(3 * DAY) } }],
    },
  });
  // Gescheitert ist ein Kauf in der Kasse oder eine Abbuchung für eine Mitgliedschaft.
  const count = async (from: Date, to: Date) => {
    const [row] = await db.$queryRaw<{ failed: number; paid: number }[]>`
      select
        (select count(*)::int from orders where status = 'failed' and created_at >= ${from} and created_at < ${to})
          + (select count(*)::int from dunning_cases where opened_at >= ${from} and opened_at < ${to}) as failed,
        (select count(*)::int from payments where status <> 'failed' and created_at >= ${from} and created_at < ${to}) as paid`;
    const { failed, paid } = row!;
    return { failed, attempts: failed + paid, share: failed / Math.max(1, failed + paid) };
  };
  const [today, before] = await Promise.all([count(ago(DAY), now), count(ago(8 * DAY), ago(DAY))]);
  const alarms: Alarm[] = [];
  if (waiting) alarms.push({ kind: 'webhook_backlog', waiting });
  if (today.attempts >= MIN_ATTEMPTS && today.share >= FAILURE_SHARE && today.share >= 2 * before.share)
    alarms.push({ kind: 'payment_failures', failed: today.failed, attempts: today.attempts });
  return alarms;
}

const texts = mailTexts(
  {
    webhook_backlog: {
      subject: 'Ereignisse von Stripe stauen sich',
      note: 'Käufe können bezahlt, aber noch nicht freigeschaltet sein. Der Worker versucht es jede Minute wieder. Hält es an, zeigt sein Protokoll die Ursache.',
    },
    payment_failures: {
      subject: 'Viele Zahlungen scheitern',
      note: 'Verglichen mit der Woche davor ist der Anteil mindestens doppelt so hoch. Die Gründe stehen bei Stripe unter Zahlungen.',
    },
    waiting: (n: number) => (n === 1 ? 'Ein Ereignis wartet' : `${n} Ereignisse warten`),
    since: ' seit mehr als 15 Minuten.',
    failed: (n: number, of: number) => `${n} von ${of} Zahlungen`,
    day: ' sind in den letzten 24 Stunden gescheitert.',
    button: 'Zum Admin-Bereich',
  },
  (tr) => ({
    webhook_backlog: {
      subject: tr('Stripe events are piling up'),
      note: tr(
        'Purchases may be paid but not unlocked yet. The worker retries every minute. If this continues, its log shows the cause.',
      ),
    },
    payment_failures: {
      subject: tr('Many payments are failing'),
      note: tr(
        'That share is at least twice as high as in the week before. Stripe lists the reasons under Payments.',
      ),
    },
    waiting: (n: number) => (n === 1 ? tr('One event has') : tr('{0} events have', n)),
    since: tr(' been waiting for more than 15 minutes.'),
    failed: (n: number, of: number) => tr('{0} of {1} payments', n, of),
    day: tr(' failed in the last 24 hours.'),
    button: tr('Go to admin area'),
  }),
);

/** Meldet Störungen allen Admins. `claim` verhindert, dass derselbe Alarm jede Minute kommt. */
export async function sendHealthAlarms(
  deps: EmailDeps,
  claim: (kind: Alarm['kind']) => Promise<boolean>,
  now = new Date(),
) {
  for (const alarm of await findAlarms(deps.db, now)) {
    if (!(await claim(alarm.kind))) continue;
    const path = alarm.kind === 'webhook_backlog' ? '/admin/server' : '/admin/zahlungen';
    await tellAdmins(deps, path, (locale) => {
      const t = texts[locale];
      return {
        ...t[alarm.kind],
        intro:
          alarm.kind === 'webhook_backlog'
            ? ['', t.waiting(alarm.waiting), t.since]
            : ['', t.failed(alarm.failed, alarm.attempts), t.day],
        button: t.button,
      };
    });
  }
}
