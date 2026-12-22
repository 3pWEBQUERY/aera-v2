import { EMAIL_QUEUE } from '@aera/core/queues';
import { createDb } from '@aera/db';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { readEnv } from './env';
import { createMailer } from './mailer';
import { sendSignInEmail } from './sign-in-email';

const env = readEnv();
const log = pino();
const db = createDb(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const deps = { db, sendMail: createMailer(env), webOrigin: env.WEB_ORIGIN };

const emails = new Worker(
  EMAIL_QUEUE,
  async (job) => {
    if (job.name === 'sign_in') return sendSignInEmail(deps, job.data);
    throw new Error(`Unbekannter Auftrag «${job.name}»`);
  },
  { connection: redis, concurrency: 10 },
);
emails.on('failed', (job, err) =>
  log.error({ err, job: job?.id, attempt: job?.attemptsMade }, 'E-Mail-Auftrag gescheitert'),
);
emails.on('error', (err) => log.error({ err }, 'Fehler in der Warteschlange'));
log.info('Worker läuft');

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await emails.close();
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
}
