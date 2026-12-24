import type { Apple } from '@aera/core/apple';
import type { Discord } from '@aera/core/discord';
import type { Channels } from '@aera/core/integrations';
import type { Storage } from '@aera/core/storage';
import type { Db } from '@aera/db';
import { releaseChannel } from '@aera/db/channels';
import { releaseServer } from '@aera/db/discord';
import { accountFiles, anonymizeAccount, deletionWaits } from '@aera/db/deletion';

/** So viele Dateien löscht der Bucket auf einmal. */
const BATCH = 1000;

/** So lange wartet eine Löschung darauf, dass Apple wieder antwortet. */
const APPLE_WAIT = 3 * 24 * 3600 * 1000;

/** Widerruft den Zugang bei Apple, wie Apple es beim Löschen verlangt. Ergibt false, wenn es noch nicht ging. */
async function revokeApple(db: Db, apple: Apple | null, user_id: string) {
  const rows = await db.oauth_accounts.findMany({ where: { user_id, provider: 'apple' } });
  for (const { subject, refresh_token_encrypted: sealed } of rows) {
    const token = sealed && apple?.open(subject, sealed);
    if (!token) {
      if (sealed) console.error('Zugang bei Apple bleibt bestehen: Schlüssel fehlt oder hat gewechselt');
      continue;
    }
    try {
      await apple!.revoke(token);
    } catch (err) {
      console.error('Widerruf bei Apple', err);
      return false;
    }
  }
  return true;
}

/** Führt fällige Löschungen aus (F-7). Bricht eine ab, holt der nächste Lauf sie nach. */
export async function deleteAccounts(
  db: Db,
  storage: Storage,
  apple: Apple | null = null,
  channels: Channels = {},
  discord: Discord | null = null,
  now = new Date(),
) {
  const due = await db.deletion_requests.findMany({
    where: { status: 'scheduled', execute_at: { lte: now } },
    select: { user_id: true, execute_at: true },
    orderBy: { execute_at: 'asc' },
  });
  let deleted = 0;
  let blocked = 0;
  for (const { user_id, execute_at } of due) {
    // Mitgliedschaften würden sonst ohne Konto weiterlaufen, und offenes Geld fände den Creator nicht mehr.
    if (await deletionWaits(db, user_id)) {
      blocked++;
      continue;
    }
    // Hält Apple uns länger hin, geht die Löschung vor.
    if (!(await revokeApple(db, apple, user_id)) && now.getTime() - execute_at.getTime() < APPLE_WAIT) {
      blocked++;
      continue;
    }
    for (const account of await db.integration_accounts.findMany({
      where: { creators: { owner_user_id: user_id } },
    }))
      await releaseChannel(channels, account, (err) => console.error('Kanal abmelden', err));
    for (const { guild_id } of await db.discord_servers.findMany({
      where: { creators: { owner_user_id: user_id } },
    }))
      await releaseServer(discord, guild_id, (err) => console.error('Discord verlassen', err));
    const files = await accountFiles(db, user_id);
    for (let i = 0; i < files.length; i += BATCH) await storage.remove(files.slice(i, i + BATCH));
    await db.$transaction((tx) => anonymizeAccount(tx, user_id, now), { timeout: 60_000 });
    deleted++;
  }
  return { deleted, blocked };
}
