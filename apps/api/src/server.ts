import { EMAIL_QUEUE, jobOptions, type SignInEmailJob } from '@aera/core/queues';
import { createDb } from '@aera/db';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { buildApp } from './app';
import { readEnv } from './env';
import { createOAuthProviders } from './lib/oauth';

const env = readEnv();
const db = createDb(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
const emails = new Queue<SignInEmailJob>(EMAIL_QUEUE, { connection: redis, defaultJobOptions: jobOptions });

const app = await buildApp({
  env,
  db,
  redis,
  oauth: createOAuthProviders(env),
  sendSignInEmail: (job) => emails.add('sign_in', job),
});
redis.on('error', (err) => app.log.error({ err }, 'Redis ist nicht erreichbar'));

app.addHook('onClose', async () => {
  await emails.close();
  await db.$disconnect();
  redis.disconnect();
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: env.HOST, port: env.PORT });
