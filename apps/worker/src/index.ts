import {
  CLOCK_QUEUE,
  DOMAIN_QUEUE,
  EMAIL_QUEUE,
  EVENT_QUEUE,
  IMPORT_INVITE,
  MEDIA_QUEUE,
  POST_EMAIL_QUEUE,
  postEmailOptions,
} from '@aera/core/queues';
import { createDomainProbe } from '@aera/core/dns';
import { createStorage } from '@aera/core/storage';
import { createDb } from '@aera/db';
import { checkDueDomains } from '@aera/db/domains';
import { Queue, Worker, type Job, type RateLimiterOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { readEnv } from './env';
import { sendGuardianEmail } from './guardian-email';
import { processImage } from './image';
import { giveUpInvite, sendImportInvite } from './import-invite';
import { createMailer } from './mailer';
import { queuePostEmails, sendPostEmail } from './post-email';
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
  limiter?: RateLimiterOptions,
) {
  const worker = new Worker(
    queue,
    async (job) => {
      const task = tasks[job.name];
      if (!task) throw new Error(`Unbekannter Auftrag «${job.name}»`);
      return task(job.data);
    },
    { connection: redis, concurrency, limiter },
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

const domains = createDomainProbe(env.WEB_ORIGIN);
const postEmails = new Queue(POST_EMAIL_QUEUE, { connection: redis });
const workers = [
  start(EMAIL_QUEUE, 10, {
    sign_in: (data) => sendSignInEmail(deps, data),
    guardian_consent: (data) => sendGuardianEmail(deps, data),
  }),
  start(
    POST_EMAIL_QUEUE,
    5,
    {
      new_post: (data) => sendPostEmail(deps, data),
      [IMPORT_INVITE]: (data) => sendImportInvite(deps, data),
    },
    (job) =>
      job.name === IMPORT_INVITE
        ? giveUpInvite(db, job.data)
        : db.email_messages.updateMany({
            where: { id: job.data.id, status: 'queued' },
            data: { status: 'failed' },
          }),
    // Resend nimmt je Konto zehn Anfragen pro Sekunde an. Die Hälfte bleibt für Anmeldungen frei.
    { max: 5, duration: 1000 },
  ),
  start(MEDIA_QUEUE, 2, { image: (data) => processImage(deps, data) }, (job) =>
    // Sonst wartet der Browser ewig auf ein Bild, das niemand mehr bearbeitet.
    db.media_assets.updateMany({
      where: { id: job.data.id, status: 'processing' },
      data: { status: 'failed' },
    }),
  ),
  start(EVENT_QUEUE, 5, { stripe: (data) => processStripeEvent(deps, data) }),
  // Eigene Schlange: Auf fremde Nameserver zu warten, darf keinen geplanten Beitrag aufhalten.
  start(DOMAIN_QUEUE, 1, { check_domains: () => checkDueDomains(db, domains) }),
  start(CLOCK_QUEUE, 1, {
    publish_posts: async () => {
      await publishDuePosts(db);
      await queuePostEmails(db, (ids) =>
        postEmails.addBulk(
          // Dieselbe Kennung verhindert, dass ein zweiter Anlauf eine Nachricht doppelt einreiht.
          ids.map((id) => ({ name: 'new_post', data: { id }, opts: { ...postEmailOptions, jobId: id } })),
        ),
      );
    },
  }),
];
// Der Plan liegt in Redis. Mehrere Worker teilen ihn sich, jede Minute läuft er einmal.
const clock = new Queue(CLOCK_QUEUE, { connection: redis });
const domainClock = new Queue(DOMAIN_QUEUE, { connection: redis });
for (const [queue, name] of [
  [clock, 'publish_posts'],
  [domainClock, 'check_domains'],
] as const)
  await queue.upsertJobScheduler(
    name,
    { every: 60_000 },
    { name, opts: { removeOnComplete: true, removeOnFail: { age: 7 * 24 * 3600 } } },
  );
log.info('Worker läuft');

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await Promise.all([...workers, clock, domainClock, postEmails].map((w) => w.close()));
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
}
