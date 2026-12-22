import 'server-only';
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
export const loadTalks = async (side: 'fan' | 'creator') =>
  (await serverApi<Page<Conversation>>(`/conversations?as=${side}`)) ?? { items: [], next_cursor: null };
