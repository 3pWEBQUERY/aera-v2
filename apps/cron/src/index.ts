import { appleEnv, createApple } from '@aera/core/apple';
import { loadEnv } from '@aera/core/env';
import { createDiscord, discordEnv } from '@aera/core/discord';
import { channelEnv, createChannels } from '@aera/core/integrations';
import { bucketEnv, createStorage } from '@aera/core/storage';
import { checkDatabaseTime, createDb } from '@aera/db';
import { createStatements } from '@aera/db/statements';
import { z } from 'zod';
import {
  cleanUpActivity,
  cleanUpAvatars,
  cleanUpFiles,
  cleanUpLogins,
  cleanUpNotices,
  cleanUpRequests,
  cleanUpWaitlists,
  cleanUpUploads,
  cleanUpVideos,
  endBans,
  expireCopies,
  expireExports,
  purgeComments,
  purgeForums,
  purgePosts,
} from './cleanup';
import { deleteAccounts } from './deletion';

// Railway Cron startet diesen Prozess nach Zeitplan. Er erledigt seine Aufgaben und endet.
const env = loadEnv(
  z.object({ DATABASE_URL: z.url(), ...bucketEnv, ...appleEnv, ...channelEnv, ...discordEnv }),
);
const db = createDb(env.DATABASE_URL);
await checkDatabaseTime(db);
const storage = createStorage(env);
// Zurückgeben lässt sich der Zugang ohne die eigene Adresse.
const channels = createChannels({ ...env, WEB_ORIGIN: '' });
const discord = createDiscord({ ...env, WEB_ORIGIN: '' });
const tasks = {
  cleanUpLogins: () => cleanUpLogins(db),
  cleanUpRequests: () => cleanUpRequests(db),
  cleanUpActivity: () => cleanUpActivity(db),
  cleanUpNotices: () => cleanUpNotices(db),
  cleanUpWaitlists: () => cleanUpWaitlists(db),
  cleanUpUploads: () => cleanUpUploads(db, storage),
  purgePosts: () => purgePosts(db),
  purgeForums: () => purgeForums(db),
  purgeComments: () => purgeComments(db),
  endBans: () => endBans(db),
  expireCopies: () => expireCopies(db, storage),
  cleanUpFiles: () => cleanUpFiles(db, storage),
  cleanUpAvatars: () => cleanUpAvatars(db, storage),
  cleanUpVideos: () => cleanUpVideos(db, storage),
  expireExports: () => expireExports(db, storage),
  createStatements: () => createStatements(db),
  deleteAccounts: () => deleteAccounts(db, storage, createApple(env), channels, discord),
};
try {
  for (const [task, run] of Object.entries(tasks)) {
    try {
      console.log(JSON.stringify({ task, ...(await run()) }));
    } catch (err) {
      // Eine gescheiterte Aufgabe hält die übrigen nicht auf, der Lauf gilt aber als gescheitert.
      console.error(task, err);
      process.exitCode = 1;
    }
  }
} finally {
  await db.$disconnect();
}
