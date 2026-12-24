/** Rollen im Team eines Creators (ST-9). Alles Übrige, etwa Design, Tarif und das Team selbst, bleibt beim Inhaber. */
export const TEAM_ROLES = ['editorial', 'moderation', 'inbox', 'finance'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export const TEAM_MAX = 20;
/** So lange lässt sich eine Einladung annehmen. Nochmals senden verlängert sie. */
export const TEAM_INVITE_DAYS = 14;

export const inviteEnd = (invitedAt: Date) =>
  new Date(invitedAt.getTime() + TEAM_INVITE_DAYS * 24 * 3600 * 1000);

/** Bekannte Rollen in fester Reihenfolge, jede einmal. */
export const toTeamRoles = (roles: readonly string[] | null | undefined) =>
  TEAM_ROLES.filter((role) => roles?.includes(role));
