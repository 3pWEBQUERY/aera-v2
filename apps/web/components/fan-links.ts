import { MEMBER_HOME } from '@/lib/paths';
import type { User } from '@/lib/types';
import type { Messages } from '@/messages';
import type { FanView } from './fan-shell';
import type { IconName } from './icons';

export type Destination = Exclude<FanView, 'notices'>;
export const links: Record<Destination, [string, IconName]> = {
  home: [MEMBER_HOME, 'home'],
  discover: ['/entdecken', 'discover'],
  library: ['/bibliothek', 'library'],
  inbox: ['/postfach', 'inbox'],
  memberships: ['/mitgliedschaften', 'memberships'],
  purchases: ['/kaeufe', 'receipt'],
  pass: ['/fan-pass', 'card'],
  football: ['/mein-heft', 'target'],
  requests: ['/anfragen', 'smile'],
  calls: ['/calls', 'camera'],
  partnerships: ['/kooperationen', 'community'],
  refer: ['/empfehlen', 'share'],
  account: ['/konto', 'person'],
};
export const primary: Destination[] = ['home', 'discover', 'library', 'inbox'];
export const creators: Destination[] = ['requests', 'calls', 'partnerships', 'refer'];

export function mineFor(football: boolean): Destination[] {
  const mine: Destination[] = ['memberships', 'purchases', 'pass'];
  if (football) mine.push('football');
  return mine;
}

/** Dorthin, wo diese Person arbeitet. Wer eine Seite und ein Team hat, wechselt im Studio. */
export function fanWorkspace(user: User, messages: Messages): { href: string; icon: IconName; name: string } {
  const t = messages.library;
  return user.team
    ? { href: '/studio', icon: 'page', name: user.team.name }
    : user.creator_id
      ? { href: '/seite', icon: 'page', name: t.page }
      : user.team_count > 0
        ? { href: '/team', icon: 'community', name: messages.team.teams }
        : { href: '/start', icon: 'page', name: t.createPage };
}
