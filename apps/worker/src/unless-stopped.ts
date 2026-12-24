import { DelayedError, type Job } from 'bullmq';

/** So lange liegt ein abgebrochener Auftrag, damit ihn nicht der Worker nimmt, der gerade endet. */
const PAUSE_MS = 1000;

/**
 * Führt einen Auftrag aus. Bricht ihn das Beenden des Workers ab, kommt er zurück in die Schlange, ohne dass ein Versuch
 * verloren geht: Mehrmals ausrollen am selben Abend liesse ein langes Video sonst scheitern.
 */
export async function unlessStopped<T>(
  job: Pick<Job, 'moveToDelayed'>,
  token: string | undefined,
  signal: AbortSignal,
  task: () => Promise<T>,
) {
  try {
    return await task();
  } catch (err) {
    if (!signal.aborted) throw err;
    await job.moveToDelayed(Date.now() + PAUSE_MS, token);
    throw new DelayedError();
  }
}
