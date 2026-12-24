import { splitInviteEnd } from '@aera/core/splits';
import type { DbLike, Prisma } from '@aera/db';
import { splitInvitesSince } from '@aera/db/splits';
import type { Env } from '../env';
import { partnerView } from './partners';

export const splitInclude = {
  posts: { select: { id: true, title: true } },
  products: { select: { id: true, name: true } },
  courses: { select: { id: true, name: true } },
  creators_splits_creator_idTocreators: true,
  creators_splits_recipient_idTocreators: true,
} satisfies Prisma.splitsInclude;
type Row = Prisma.splitsGetPayload<{ include: typeof splitInclude }>;

/** Schema `Split`. `given` ist die Sicht der Seite, die abgibt, `received` jene der Seite, die bekommt. */
export async function splitView(db: DbLike, env: Env, row: Row, direction: 'given' | 'received') {
  const giver = row.creators_splits_creator_idTocreators;
  const partner = direction === 'given' ? row.creators_splits_recipient_idTocreators : giver;
  const named = row.products ?? row.courses;
  const target = row.posts ?? (named && { id: named.id, title: named.name });
  return {
    id: row.id,
    direction,
    status: row.status === 'invited' && row.invited_at < splitInvitesSince() ? 'expired' : row.status,
    scope: row.scope,
    kinds: row.kinds,
    target,
    role: row.role,
    share_bps: row.share_bps,
    partner: partner && (await partnerView(db, env, partner)),
    email: direction === 'given' && !partner ? row.email : null,
    invited_at: row.invited_at,
    expires_at: row.status === 'invited' ? splitInviteEnd(row.invited_at) : null,
    accepted_at: row.accepted_at,
  };
}

/** Offene Einladungen, die dieses Konto annehmen kann: an seine Seite oder an seine bestätigte Adresse. */
export async function splitInvitesFor(
  db: DbLike,
  userId: string,
  creatorId: string | null,
): Promise<Prisma.splitsWhereInput> {
  const { email, email_verified_at } = await db.users.findUniqueOrThrow({ where: { id: userId } });
  return {
    status: 'invited',
    invited_at: { gt: splitInvitesSince() },
    OR: [
      ...(creatorId ? [{ recipient_id: creatorId }] : []),
      ...(email && email_verified_at ? [{ recipient_id: null, email }] : []),
    ],
    // An sich selbst lässt sich nichts abgeben, auch nicht über eine zweite Adresse.
    ...(creatorId && { creator_id: { not: creatorId } }),
    creators_splits_creator_idTocreators: { status: { not: 'deleted' } },
  };
}
