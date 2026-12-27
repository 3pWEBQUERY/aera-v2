import type { TeamRole } from '@aera/core/team';
import type { Creator, User } from './types';

/** Direktaufrufe und Navigation verwenden dieselben Tarifrechte. */
export function allowsStudioPath({ plan_access }: Creator, path: string) {
  if (/^\/studio\/team(?:\/|$)/.test(path)) return plan_access.team;
  if (/^\/studio\/highlights(?:\/|$)/.test(path)) return plan_access.highlights;
  return true;
}

type Acting = Pick<User, 'team'>;

/** Ob diese Person das darf: der Inhaber immer, ein Teammitglied mit einer der genannten Rollen (ST-9). */
export const may = ({ team }: Acting, ...roles: TeamRole[]) =>
  !team || team.roles.some((role) => roles.includes(role));

/** Bereiche des Studios, die auch das Team öffnen darf. Was fehlt, gehört dem Inhaber. */
const AREAS: [path: string, ...roles: TeamRole[]][] = [
  ['/studio/aktivitaet', 'moderation', 'inbox', 'finance'],
  ['/studio/vereinsheft', 'editorial', 'moderation', 'finance'],
  ['/studio/beitraege', 'editorial'],
  ['/studio/kalender', 'editorial'],
  ['/studio/sammlungen', 'editorial'],
  ['/studio/highlights', 'editorial'],
  ['/studio/kommentare', 'moderation'],
  ['/studio/forum', 'moderation'],
  ['/studio/chat', 'moderation'],
  // Einstellen kann ein Forum oder einen Kanal nur der Inhaber.
  ['/studio/forum/'],
  ['/studio/chat/'],
  ['/studio/forum/auswertung', 'moderation'],
  ['/studio/forum/meldungen', 'moderation'],
  ['/studio/postfach', 'inbox'],
  ['/studio/rundnachrichten', 'inbox'],
  ['/studio/anfragen', 'inbox'],
  // Was es zu bestellen gibt und zu welchem Preis, bestimmt der Inhaber.
  ['/studio/anfragen/angebote'],
  ['/studio/einnahmen', 'finance'],
  ['/studio/exporte', 'finance'],
  ['/studio/auswertungen', 'finance'],
  // Zahlen eines Beitrags zeigen auch seinen Entwurf.
  ['/studio/auswertungen/', 'editorial'],
];
export function mayOpen(user: Acting, path: string) {
  if (!user.team || path === '/studio') return true;
  const [, ...roles] = AREAS.findLast(([area]) => path === area || path.startsWith(area)) ?? [''];
  return roles.length > 0 && may(user, ...roles);
}
