import { loadEnv } from '@aera/core/env';
import { createDb } from '@aera/db';
import { z } from 'zod';
import { cleanUpLogins } from './cleanup';

// Railway Cron startet diesen Prozess nach Zeitplan. Er erledigt seine Aufgaben und endet.
const env = loadEnv(z.object({ DATABASE_URL: z.url() }));
const db = createDb(env.DATABASE_URL);
try {
  console.log(JSON.stringify({ task: 'cleanUpLogins', ...(await cleanUpLogins(db)) }));
} finally {
  await db.$disconnect();
}
