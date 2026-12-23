import type { ChildProcess } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

/**
 * Lässt kurze Videos an einem langen vorbei: Solange ein kurzes läuft, hält ffmpeg beim langen an (SIGSTOP) und macht
 * danach an derselben Stelle weiter. So rechnet immer nur eines.
 *
 * Damit das lange auch bei vielen kurzen fertig wird, bekommt es nach jeder Pause mindestens halb so viel Zeit, wie sie
 * gedauert hat.
 */
export function createTurns(now = () => performance.now()) {
  let child: ChildProcess | null = null;
  let pausedAt: number | null = null;
  let pausedMs = 0;
  /** Vorher beginnt kein weiteres kurzes, solange ein langes läuft. */
  let owedUntil = 0;

  /** Für ein kurzes Video. Es läuft höchstens eines auf einmal. */
  async function short<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    while (child && now() < owedUntil) await wait(Math.min(1000, owedUntil - now()), undefined, { signal });
    const start = now();
    pausedAt = start;
    child?.kill('SIGSTOP');
    try {
      return await task();
    } finally {
      const end = now();
      pausedMs += end - start;
      pausedAt = null;
      owedUntil = end + (end - start) / 2;
      child?.kill('SIGCONT');
    }
  }

  return {
    short,
    /** Meldet das laufende ffmpeg des langen Videos an. */
    attach(process: ChildProcess) {
      child = process;
      if (pausedAt !== null) process.kill('SIGSTOP');
      process.once('close', () => {
        if (child === process) child = null;
      });
    },
    paused: () => pausedAt !== null,
    /** Alle Pausen bisher zusammen, damit sie nicht als Rechenzeit zählen. */
    pausedMs: () => pausedMs + (pausedAt === null ? 0 : now() - pausedAt),
  };
}
export type Turns = ReturnType<typeof createTurns>;
