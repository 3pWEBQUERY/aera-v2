import type { TeamRole } from '@aera/core/team';
import type { DbLike } from './index';

/** Ob der laufende Tarif dieser Seite Team-Rollen enthält. */
export const hasTeamPlan = async (db: DbLike, creator_id: string) =>
  (await db.creator_plans.count({ where: { creator_id, ended_at: null, plans: { team_roles: true } } })) > 0;

/** Konten, die für diese Seite in einem Bereich arbeiten: der Inhaber und, je nach Tarif, sein Team (ST-9). */
export async function creatorUsers(
  db: DbLike,
  creator: { id: string; owner_user_id: string },
  role: TeamRole,
) {
  const members = await db.creator_members.findMany({
    where: { creator_id: creator.id, user_id: { not: null }, roles: { has: role } },
    select: { user_id: true },
  });
  const team = members.length > 0 && (await hasTeamPlan(db, creator.id));
  return [creator.owner_user_id, ...(team ? members.map(({ user_id }) => user_id!) : [])];
}
