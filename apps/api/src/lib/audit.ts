import type { DbLike, Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { hasRole, requireAuth } from '../plugins/sessions';

interface Entry {
  /** Bereich und Vorgang, etwa «report.dismiss». */
  action: string;
  target_type: string;
  target_id: string;
  creator_id?: string | null;
  details?: Prisma.InputJsonObject;
}

/**
 * Hält eine Handlung im Admin-Bereich fest (A-10). Gehört in dieselbe Transaktion wie die Handlung selbst, damit es
 * keine ohne Eintrag gibt. Die Datenbank lässt weder Ändern noch Löschen zu.
 */
export async function audit(tx: DbLike, request: FastifyRequest, entry: Entry) {
  const auth = requireAuth(request);
  await tx.audit_log.create({
    data: {
      ...entry,
      actor_user_id: auth.userId,
      actor_kind: hasRole(auth, 'admin') ? 'admin' : 'moderator',
      ip: request.ip,
    },
  });
}
