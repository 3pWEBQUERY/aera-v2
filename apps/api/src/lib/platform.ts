import type { Flag } from '@aera/core/flags';
import type { DbLike, system_messages } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { Problem } from './problem';
import { requestLocale } from './users';

/** Bricht ab, wenn ein Admin diese Funktion ausgeschaltet hat (A-9). Ohne Eintrag gilt sie als eingeschaltet. */
export async function requireFlag(db: DbLike, key: Flag) {
  const flag = await db.feature_flags.findUnique({ where: { key } });
  if (flag && !flag.enabled) {
    throw new Problem(409, 'feature_paused', 'Diese Funktion ist vorübergehend ausgeschaltet');
  }
}

/** Schema `SystemMessage` in der Sprache der Anfrage. */
export const messageView = (row: system_messages, request: FastifyRequest) => ({
  id: row.id,
  audience: row.audience,
  severity: row.severity,
  body: requestLocale(request) === 'en' ? row.body_en : row.body_de,
  starts_at: row.starts_at,
  ends_at: row.ends_at,
});

const WEIGHT = ['critical', 'warning', 'info'];

/** Laufende Systemmeldungen für diese Person, die dringendste zuerst. */
export async function currentMessages(db: DbLike, request: FastifyRequest) {
  const now = new Date();
  const rows = await db.system_messages.findMany({
    where: {
      audience: { in: ['all', request.auth?.creatorId ? 'creators' : 'fans'] },
      starts_at: { lte: now },
      OR: [{ ends_at: null }, { ends_at: { gt: now } }],
    },
    orderBy: { starts_at: 'desc' },
    take: 20,
  });
  return rows
    .sort((a, b) => WEIGHT.indexOf(a.severity) - WEIGHT.indexOf(b.severity))
    .map((row) => messageView(row, request));
}
