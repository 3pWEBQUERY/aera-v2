import { QUEUES, type QueueName } from '@aera/core/queues';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

const FAILED_MAX = 10;

export interface QueueStatus {
  /** Laufende Worker. */
  workers: number;
  queues: { name: QueueName; waiting: number; active: number; failed: number }[];
  /** Neuste zuerst. Den Inhalt nennt die Liste nie, er kann E-Mail-Adressen enthalten. */
  failed: { queue: QueueName; name: string; failed_at: Date }[];
}
export interface QueueReader {
  read(): Promise<QueueStatus>;
  close(): Promise<unknown>;
}

/** Zustand der Warteschlangen für den Admin-Bereich (A-11). Liest nur. */
export function createQueueReader(redis: Redis): QueueReader {
  const all = QUEUES.map((name) => ({ name, queue: new Queue(name, { connection: redis }) }));
  return {
    async read() {
      const rows = await Promise.all(
        all.map(async ({ name, queue }) => {
          const [counts, scheduled, jobs] = await Promise.all([
            queue.getJobCounts('waiting', 'prioritized', 'delayed', 'active', 'failed'),
            queue.getJobSchedulersCount(),
            queue.getFailed(0, FAILED_MAX - 1),
          ]);
          const { waiting = 0, prioritized = 0, delayed = 0, active = 0, failed = 0 } = counts;
          return {
            // Jeder Auftrag nach der Uhr steht immer einmal für das nächste Mal bereit.
            row: {
              name,
              waiting: waiting + prioritized + Math.max(0, delayed - scheduled),
              active,
              failed,
            },
            failed: jobs.map((job) => ({
              queue: name,
              name: job.name,
              failed_at: new Date(job.finishedOn ?? job.timestamp),
            })),
          };
        }),
      );
      return {
        workers: await all[0]!.queue.getWorkersCount(),
        queues: rows.map(({ row }) => row),
        failed: rows
          .flatMap((entry) => entry.failed)
          .sort((a, b) => b.failed_at.getTime() - a.failed_at.getTime())
          .slice(0, FAILED_MAX),
      };
    },
    close: () => Promise.all(all.map(({ queue }) => queue.close())),
  };
}
