import 'server-only';
import { addDays, fromLocal } from '@aera/core/time';
import { redirect } from 'next/navigation';
import { serverApi } from './server';
import type { Page, PostDraft } from './types';

export async function loadPosts(query: Record<string, string | undefined>): Promise<Page<PostDraft>> {
  const given = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (await serverApi<Page<PostDraft>>(`/posts?${new URLSearchParams(given)}`)) ?? redirect('/anmelden');
}

/** Alle Beiträge einer Auswahl, über mehrere Seiten der Liste hinweg. */
async function loadAll(query: Record<string, string>) {
  const items: PostDraft[] = [];
  let cursor: string | undefined;
  do {
    const page = await loadPosts({ ...query, limit: '100', cursor });
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return items;
}

export const timeOf = (post: PostDraft) => post.published_at ?? post.publish_at ?? '';

/** Alles, was sich in eine Sammlung legen lässt. */
export const loadAllPosts = () => loadAll({});

/** Geplante Beiträge, der nächste zuerst. */
export const loadScheduled = async () =>
  (await loadAll({ status: 'scheduled' })).sort((a, b) => timeOf(a).localeCompare(timeOf(b)));

/** Was an diesen Tagen erschienen oder geplant ist, nach Zeit geordnet. */
export const loadDays = async (days: string[], zone: string) =>
  (
    await loadAll({
      from: fromLocal(days[0]!, '00:00', zone).toISOString(),
      to: fromLocal(addDays(days.at(-1)!, 1), '00:00', zone).toISOString(),
    })
  ).sort((a, b) => timeOf(a).localeCompare(timeOf(b)));
