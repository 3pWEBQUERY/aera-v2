import type { DbLike, Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { hasRole, requireAuth } from '../plugins/sessions';

interface Entry {
  /** Bereich und Vorgang, etwa «report.dismiss». */
  action: string;
  target_type: string;
  target_id: string;
  creator_id?: string | null;
  /** `creator` für das, was Inhaber und Team auf einer Seite tun. */
  actor_kind?: 'creator';
  details?: Prisma.InputJsonObject;
}

/**
 * Hält eine Handlung im Admin-Bereich oder im Team einer Seite fest (A-10, ST-9). Gehört in dieselbe Transaktion wie die Handlung selbst, damit es
 * keine ohne Eintrag gibt. Die Datenbank lässt weder Ändern noch Löschen zu.
 */
export async function audit(tx: DbLike, request: FastifyRequest, entry: Entry) {
  const auth = requireAuth(request);
  await tx.audit_log.create({
    data: {
      actor_kind: hasRole(auth, 'admin') ? 'admin' : 'moderator',
      ...entry,
      actor_user_id: auth.userId,
      ip: request.ip,
    },
  });
}
