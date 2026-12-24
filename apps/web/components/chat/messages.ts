'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { withQuery, type ChatMessage, type ChatPage } from '@/lib/community';
import { isLive, useRealtime } from '@/lib/realtime';

/** So oft fragt die Seite selbst nach, wenn keine Verbindung steht. */
const POLL_MS = 15_000;
/** Mehr lädt die API nicht auf einmal. */
const MOST = 100;

export interface ChatState extends ChatPage {
  /** Darunter kommen noch neuere, die nicht geladen sind. */
  newer: boolean;
}

/** Fügt eine Nachricht an ihrer Stelle ein oder ersetzt sie. Die Kennungen steigen mit der Zeit. */
const put = (items: ChatMessage[], message: ChatMessage) =>
  [...items.filter(({ id }) => id !== message.id), message].sort((a, b) => (a.id < b.id ? -1 : 1));

/**
 * Legt den neusten Stand über die geladenen Nachrichten. Was darin fehlt, ist gelöscht. Liegt eine Lücke dazwischen,
 * zählt nur der neue.
 */
export function mergeLatest(old: ChatState, fresh: ChatPage): ChatState {
  const [first] = fresh.items;
  const kept = first && fresh.more ? old.items.filter(({ id }) => id < first.id) : [];
  const joined = !fresh.more || old.items.some(({ id }) => fresh.items.some((item) => item.id === id));
  return joined
    ? { items: [...kept, ...fresh.items], more: fresh.more && old.more, newer: false }
    : { ...fresh, newer: false };
}

/** Nachrichten eines Kanals oder einer Unterhaltung darin, immer auf dem Stand des Servers. */
export function useMessages(
  { forumId, handle, parentId }: { forumId: string; handle: string; parentId?: string },
  first: ChatState,
  signedIn: boolean,
) {
  const [state, setState] = useState(first);
  const latest = useRef(state);
  latest.current = state;
  const path = `/chats/${forumId}/messages`;

  /** Lädt eine Nachricht neu. Ist sie weg, verschwindet sie. */
  async function refresh(id: string) {
    try {
      const message = await api<ChatMessage>('GET', `${path}/${id}`);
      setState((old) => {
        const known = old.items.some((item) => item.id === id);
        const [oldest] = old.items;
        // Älteres und Neueres, das hier nicht geladen ist, bleibt draussen.
        if (!known && (old.newer || (old.more && oldest && id < oldest.id))) return old;
        return { ...old, items: put(old.items, message) };
      });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 404) return;
      setState((old) => ({ ...old, items: old.items.filter((item) => item.id !== id) }));
    }
  }
  /** Holt nach, was während eines Unterbruchs dazukam. */
  async function catchUp() {
    if (latest.current.newer) return;
    const limit = String(Math.min(MOST, Math.max(50, latest.current.items.length)));
    const fresh = await api<ChatPage>('GET', withQuery(path, { parent_id: parentId, limit })).catch(
      () => null,
    );
    if (fresh) setState((old) => (old.newer ? old : mergeLatest(old, fresh)));
  }
  useRealtime(
    (event) => {
      if (event.type === 'resume') return void catchUp();
      if (event.type !== 'chat' || event.forum_id !== forumId) return;
      if (event.parent_id === (parentId ?? null)) void refresh(event.id);
      // Unter der Nachricht steht, wie viele geantwortet haben.
      else if (!parentId && event.parent_id) void refresh(event.parent_id);
    },
    signedIn,
    handle,
  );
  const poll = useRef(catchUp);
  poll.current = catchUp;
  useEffect(() => {
    const timer = setInterval(() => {
      if (!isLive() && document.visibilityState === 'visible') void poll.current();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  return {
    ...state,
    refresh,
    add: (message: ChatMessage) => setState((old) => ({ ...old, items: put(old.items, message) })),
    drop: (id: string) => setState((old) => ({ ...old, items: old.items.filter((item) => item.id !== id) })),
    change: (id: string, next: Partial<ChatMessage>) =>
      setState((old) => ({
        ...old,
        items: old.items.map((item) => (item.id === id ? { ...item, ...next } : item)),
      })),
    /** `ready` läuft, bevor das Ältere erscheint, damit sich die Stelle merken lässt. */
    async older(ready: () => void) {
      const page = await api<ChatPage>(
        'GET',
        withQuery(path, { parent_id: parentId, before: latest.current.items[0]?.id }),
      );
      ready();
      setState((old) => ({ ...old, items: [...page.items, ...old.items], more: page.more }));
    },
    async newerOnes() {
      const last = latest.current.items.at(-1);
      const page = await api<ChatPage>('GET', withQuery(path, { parent_id: parentId, from: last?.id }));
      setState((old) => ({
        ...old,
        items: [...old.items.filter(({ id }) => id !== last?.id), ...page.items],
        newer: page.more,
      }));
    },
  };
}
