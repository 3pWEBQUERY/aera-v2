import 'server-only';
import type { ForumKind } from '@aera/core/forum';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type {
  ChatMessage,
  ChatPage,
  CommunityAuthor,
  ForumComment,
  ForumHit,
  ForumList,
  ForumSettings,
  ForumThread,
  ForumThreadPage,
  NoticePage,
} from './community';
import { serverApi } from './server';
import { load } from './site';
import type { Page } from './types';

const site = (handle: string) => `/creators/${encodeURIComponent(handle)}`;

export const loadForums = cache((handle: string) => load<ForumList>(`${site(handle)}/forums`));
export const loadChats = cache((handle: string) => load<ForumList>(`${site(handle)}/forums?kind=chat`));
export const loadMessages = (forumId: string, query: Record<string, string> = {}) =>
  load<ChatPage>(`/chats/${forumId}/messages?${new URLSearchParams(query)}`);
/** Null, wenn es die Nachricht nicht mehr gibt. */
export const loadMessage = (forumId: string, id: string) =>
  serverApi<ChatMessage>(`/chats/${forumId}/messages/${encodeURIComponent(id)}`).catch(() => null);
export const loadThreads = (forumId: string, query: Record<string, string>) =>
  load<Page<ForumThread>>(`/forums/${forumId}/threads?${new URLSearchParams(query)}`);
export const loadThread = cache((handle: string, forum: string, thread: string) =>
  load<ForumThreadPage>(
    `${site(handle)}/forums/${encodeURIComponent(forum)}/threads/${encodeURIComponent(thread)}`,
  ),
);
export const loadForumComments = (threadId: string, query: Record<string, string>) =>
  load<Page<ForumComment>>(`/threads/${threadId}/comments?${new URLSearchParams(query)}`);
export const searchThreads = (handle: string, query: Record<string, string>) =>
  load<Page<ForumHit>>(`${site(handle)}/threads?${new URLSearchParams(query)}`);
export const loadRanking = (forumId: string) =>
  load<{ items: CommunityAuthor[] }>(`/forums/${forumId}/ranking`);

export const loadForumSettings = async (kind: ForumKind = 'forum') =>
  ((await serverApi<Page<ForumSettings>>(`/forums?kind=${kind}`)) ?? redirect('/anmelden')).items;
export const loadNotices = (cursor?: string) =>
  serverApi<NoticePage>(`/community-notices${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
