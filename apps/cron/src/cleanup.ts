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
