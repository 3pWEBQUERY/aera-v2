import type { Storage } from '@aera/core/storage';
import type { Db } from '@aera/db';

const DAY = 24 * 3600 * 1000;

/** Entfernt abgelaufene Anmelde-Links nach einem Tag und beendete Sitzungen nach 30 Tagen. */
export async function cleanUpLogins(db: Db, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const [links, sessions] = await Promise.all([
    db.login_tokens.deleteMany({ where: { expires_at: { lt: ago(1) } } }),
    db.sessions.deleteMany({
      where: { OR: [{ expires_at: { lt: ago(30) } }, { revoked_at: { lt: ago(30) } }] },
    }),
  ]);
  return { links: links.count, sessions: sessions.count };
}

/** Entfernt angemeldete, aber nie abgeschlossene Uploads und unlesbare Dateien nach einem Tag, je Lauf höchstens 1000. */
export async function cleanUpUploads(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.media_assets.findMany({
    where: {
      status: { in: ['awaiting_upload', 'failed'] },
      storage_key: { not: null },
      created_at: { lt: new Date(now.getTime() - DAY) },
    },
    select: { id: true, storage_key: true },
    take: 1000,
  });
  await storage.remove(rows.map((r) => r.storage_key!));
  await db.media_assets.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
  return { uploads: rows.length };
}

/** Entfernt abgelaufene Exporte aus dem Bucket, je Lauf höchstens 1000. */
export async function expireExports(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.export_jobs.findMany({
    where: { status: 'ready', expires_at: { lte: now } },
    select: { id: true, storage_key: true },
    take: 1000,
  });
  await storage.remove(rows.flatMap((r) => r.storage_key ?? []));
  await db.export_jobs.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { status: 'expired', storage_key: null },
  });
  return { exports: rows.length };
}
