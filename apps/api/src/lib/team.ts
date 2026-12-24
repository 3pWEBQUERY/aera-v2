import { inviteEnd, TEAM_INVITE_DAYS, toTeamRoles } from '@aera/core/team';
import type { creator_members, DbLike, Prisma } from '@aera/db';

/** Älteste Einladung, die sich noch annehmen lässt. */
const since = () => new Date(Date.now() - TEAM_INVITE_DAYS * 24 * 3600 * 1000);

/** Offene Einladungen an die bestätigte Adresse eines Kontos. */
export async function invitesFor(db: DbLike, userId: string): Promise<Prisma.creator_membersWhereInput> {
  const { email, email_verified_at } = await db.users.findUniqueOrThrow({ where: { id: userId } });
  // Ohne Adresse passt keine Zeile.
  if (!email || !email_verified_at) return { id: { in: [] } };
  return { email, user_id: null, invited_at: { gt: since() } };
}

/** Schema `TeamMember` aus openapi.yaml, für den Inhaber. */
export const memberView = (
  row: creator_members & { users_creator_members_user_idTousers: { display_name: string | null } | null },
) => ({
  id: row.id,
  email: row.email,
  name: row.users_creator_members_user_idTousers?.display_name ?? null,
  roles: toTeamRoles(row.roles),
  status: row.user_id ? 'active' : inviteEnd(row.invited_at) > new Date() ? 'invited' : 'expired',
  invited_at: row.invited_at,
  accepted_at: row.accepted_at,
});
