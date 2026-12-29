import { createStorage } from '@aera/core/storage';
import { createDb } from '@aera/db';
import { readEnv } from '../env';
import { seedDemo } from './seed';
import { seedDemoWebsites } from './websites';

const env = readEnv();
const local = (url: string) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const websitesOnly = process.argv[2] === '--websites-only';
const args = process.argv.slice(websitesOnly ? 3 : 2);
const development =
  !args.length &&
  env.NODE_ENV !== 'production' &&
  [env.DATABASE_URL, env.BUCKET_ENDPOINT, env.WEB_ORIGIN].every(local);
const publish =
  env.NODE_ENV === 'production' &&
  env.WEB_ORIGIN === 'https://ovateo.com' &&
  args.length === 1 &&
  args[0] === '--publish=' + env.WEB_ORIGIN;
if (!development && !publish) {
  throw new Error('Demo-Import abgebrochen. Bitte Ziel und Umgebung prüfen.');
}
const db = createDb(env.DATABASE_URL);
try {
  const count = websitesOnly ? await seedDemoWebsites(db, env) : await seedDemo(db, createStorage(env), env);
  console.log(
    `${count} neue ${websitesOnly ? 'Demo-Websites' : 'Demo-Creator'}. ${env.WEB_ORIGIN}/entdecken?suche=demo-`,
  );
} finally {
  await db.$disconnect();
}
