import { z } from 'zod';
import type { Episode } from './episodes';
import type { CommunityGoal } from './ecosystem';

export const panelMode = z.enum(['episode', 'poll', 'goal']);
export type PanelMode = z.infer<typeof panelMode>;
const target = { id: z.uuid(), version: z.int().positive(), revision: z.int().nonnegative() };
export const panelCommand = z.discriminatedUnion('action', [
  z.strictObject({ ...target, action: z.literal('display'), mode: panelMode.nullable() }),
  z.strictObject({ ...target, action: z.literal('voting'), closed: z.boolean() }),
]);
export type PanelCommand = z.infer<typeof panelCommand>;
export type PanelState = {
  id: string;
  revision: number;
  mode: PanelMode | null;
  challenge: CommunityGoal | null;
};

type Header = { sponsor?: string; id: string; handle: string; title: string; url: string };
export type CommunityPanel = Header &
  (
    | { mode: 'episode' }
    | { mode: 'poll'; question: string; closed: boolean; choices: { label: string; votes: number }[] }
    | { mode: 'goal'; goal: number; count: number }
  );

// Explicit public projection also used for the private rehearsal in the studio.
export function panelView(
  mode: PanelMode | null,
  item: Episode,
  challenge: CommunityGoal | null,
  handle: string,
  home: string,
): CommunityPanel | null {
  const { id, content, votes } = item;
  const url = home + '/serie/' + id;
  const base = { id, handle, title: content.title, ...(item.sponsor && { sponsor: item.sponsor }) };
  if (mode === 'episode') return { ...base, mode, url };
  if (mode === 'goal' && content.steps.length && challenge?.goal)
    return { ...base, mode, url: url + '#mitmachen', goal: challenge.goal, count: challenge.count };
  if (mode === 'poll' && content.question && content.choices.length >= 2)
    return {
      ...base,
      mode,
      url: url + '#abstimmung',
      question: content.question,
      closed: content.closed,
      choices: content.choices.map((label, i) => ({ label, votes: votes[i] ?? 0 })),
    };
  return null;
}

export function panelUrl(origin: string, handle: string, de: boolean, light: boolean) {
  const source = new URL('/stream-shop/' + encodeURIComponent(handle), origin);
  source.searchParams.set('view', 'community');
  source.searchParams.set('lang', de ? 'de' : 'en');
  source.searchParams.set('theme', light ? 'light' : 'dark');
  return source.href;
}
