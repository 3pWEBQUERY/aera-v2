import type { Storage } from '@aera/core/storage';
import type { Db } from '@aera/db';
import { accountFiles, anonymizeAccount, deletionBlocker } from '@aera/db/deletion';

/** So viele Dateien löscht der Bucket auf einmal. */
const BATCH = 1000;

/** Führt fällige Löschungen aus (F-7). Bricht eine ab, holt der nächste Lauf sie nach. */
export async function deleteAccounts(db: Db, storage: Storage, now = new Date()) {
  const due = await db.deletion_requests.findMany({
    where: { status: 'scheduled', execute_at: { lte: now } },
    select: { user_id: true },
    orderBy: { execute_at: 'asc' },
  });
  let deleted = 0;
  let blocked = 0;
  for (const { user_id } of due) {
    // Seit dem Antrag kann eine Mitgliedschaft dazugekommen sein. Sie würde sonst ohne Konto weiterlaufen.
    if (await deletionBlocker(db, user_id)) {
      blocked++;
      continue;
    }
    const files = await accountFiles(db, user_id);
    for (let i = 0; i < files.length; i += BATCH) await storage.remove(files.slice(i, i + BATCH));
    await db.$transaction((tx) => anonymizeAccount(tx, user_id, now), { timeout: 60_000 });
    deleted++;
  }
  return { deleted, blocked };
}
