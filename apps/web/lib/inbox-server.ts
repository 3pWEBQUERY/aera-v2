import 'server-only';
import type { InboxPage, Group } from './inbox';
import { notFound } from 'next/navigation';
import { serverApi } from './server';
import type { Conversation, Message, Page } from './types';

/** Gespräch aus der Adresse mit seinen neusten Nachrichten. Ohne Auswahl ergibt es null. */
export async function loadTalk(id: string[] | undefined) {
  if (!id) return null;
  if (id.length > 1 || !/^[0-9a-f-]{36}$/.test(id[0]!)) notFound();
  const path = `/conversations/${id[0]}`;
  const [conversation, messages] = await Promise.all([
    serverApi<Conversation>(path),
    serverApi<Page<Message>>(`${path}/messages`),
  ]);
  return conversation && messages && { conversation, messages };
}
export const loadTalks = async (side: 'fan' | 'creator'): Promise<InboxPage> =>
  (await serverApi<InboxPage>(`/conversations?as=${side}&groups=1`)) ?? { items: [], next_cursor: null };

export async function loadGroup(id: string[], side: 'creator' | 'fan') {
  if (id.length !== 2 || !/^[0-9a-f-]{36}$/.test(id[1]!)) notFound();
  const group = await serverApi<Group>(`/inbox/groups/${id[1]}`);
  if (!group || group.admin !== (side === 'creator')) notFound();
  return group;
}
