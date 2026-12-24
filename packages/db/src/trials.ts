import type { Db } from './index';

/** So lange vor dem Ende der Probezeit geht die Erinnerung hinaus (E-10). */
const REMINDER_MS = 2 * 24 * 3600_000;
const BATCH = 100;

/**
 * Reiht E-Mails zur Probezeit ein: eine zum Beginn, eine vor der ersten Abbuchung. Bei einer sehr kurzen Probezeit
 * steht das Ende schon in der ersten.
 */
export async function queueTrials(
  db: Db,
  queue: (job: { id: string; notice: 1 | 2 }) => Promise<unknown>,
  now = new Date(),
) {
  const soon = new Date(now.getTime() + REMINDER_MS);
  const running = { trial_converted_at: null, ended_at: null, status: 'active', trial_ends_at: { gt: now } };
  const due = await db.subscriptions.findMany({
    where: {
      ...running,
      OR: [
        { trial_notices: 0 },
        {
          trial_notices: 1,
          cancel_at_period_end: false,
          trial_ends_at: { gt: now, lte: soon },
        },
      ],
    },
    orderBy: { trial_ends_at: 'asc' },
    take: BATCH,
  });
  for (const { id, trial_notices, trial_ends_at } of due) {
    const notice = trial_notices === 0 ? 1 : 2;
    await queue({ id, notice });
    await db.subscriptions.update({
      where: { id },
      data: { trial_notices: notice === 1 && trial_ends_at! <= soon ? 2 : notice },
    });
  }
}
