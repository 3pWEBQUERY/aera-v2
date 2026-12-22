import { CLOCK_QUEUE, EMAIL_QUEUE, EVENT_QUEUE, MEDIA_QUEUE } from '@aera/core/queues';
import { createStorage } from '@aera/core/storage';
import { createDb } from '@aera/db';
import { Queue, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { readEnv } from './env';
import { sendGuardianEmail } from './guardian-email';
import { processImage } from './image';
import { createMailer } from './mailer';
import { publishDuePosts } from './scheduled-posts';
import { sendSignInEmail } from './sign-in-email';
import { processStripeEvent } from './stripe-event';

const env = readEnv();
const log = pino();
const db = createDb(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const deps = {
  db,
  sendMail: createMailer(env),
  webOrigin: env.WEB_ORIGIN,
  storage: createStorage(env),
};

function start(
  queue: string,
  concurrency: number,
  tasks: Record<string, (data: unknown) => Promise<unknown>>,
  onGiveUp?: (job: Job) => Promise<unknown>,
) {
  const worker = new Worker(
    queue,
    async (job) => {
      const task = tasks[job.name];
      if (!task) throw new Error(`Unbekannter Auftrag «${job.name}»`);
      return task(job.data);
    },
    { connection: redis, concurrency },
  );
  worker.on('failed', (job, err) => {
    log.error({ err, queue, job: job?.id, attempt: job?.attemptsMade }, 'Auftrag gescheitert');
    if (job && onGiveUp && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      onGiveUp(job).catch((err) => log.error({ err, queue, job: job.id }, 'Nacharbeit gescheitert'));
    }
  });
  worker.on('error', (err) => log.error({ err, queue }, 'Fehler in der Warteschlange'));
  return worker;
}

const workers = [
  start(EMAIL_QUEUE, 10, {
    sign_in: (data) => sendSignInEmail(deps, data),
    guardian_consent: (data) => sendGuardianEmail(deps, data),
  }),
  start(MEDIA_QUEUE, 2, { image: (data) => processImage(deps, data) }, (job) =>
    // Sonst wartet der Browser ewig auf ein Bild, das niemand mehr bearbeitet.
    db.media_assets.updateMany({
      where: { id: job.data.id, status: 'processing' },
      data: { status: 'failed' },
    }),
  ),
  start(EVENT_QUEUE, 5, { stripe: (data) => processStripeEvent(deps, data) }),
  start(CLOCK_QUEUE, 1, { publish_posts: () => publishDuePosts(db) }),
];
// Der Plan liegt in Redis. Mehrere Worker teilen ihn sich, jede Minute läuft er einmal.
const clock = new Queue(CLOCK_QUEUE, { connection: redis });
await clock.upsertJobScheduler(
  'publish_posts',
  { every: 60_000 },
  { name: 'publish_posts', opts: { removeOnComplete: true, removeOnFail: { age: 7 * 24 * 3600 } } },
);
log.info('Worker läuft');

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await Promise.all([...workers, clock].map((w) => w.close()));
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
}
