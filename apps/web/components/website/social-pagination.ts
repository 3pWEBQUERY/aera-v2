'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Page, PostView } from '@/lib/types';
import type { SocialData } from './social-posts';

/** Der Browserverlauf merkt sich nur die Position. Beim Zurückgehen holt jede weitere Seite ihre aktuellen Rechte. */
async function append(handle: string, page: Page<PostView>, signal?: AbortSignal) {
  if (!page.next_cursor) return page;
  const params = new URLSearchParams({ sort: 'newest', limit: '12', cursor: page.next_cursor });
  const next = await api<Page<PostView>>(
    'GET',
    '/creators/' + encodeURIComponent(handle) + '/posts?' + params,
    undefined,
    undefined,
    false,
    signal,
  );
  const ids = new Set(page.items.map((p) => p.id));
  return {
    items: [...page.items, ...next.items.filter((p) => !ids.has(p.id))],
    next_cursor: next.next_cursor,
  };
}

export function useSocialPosts(handle: string, data?: SocialData) {
  const [more, setMore] = useState<{ source: SocialData; page: Page<PostView> } | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  // Nach einer neuen Serverantwort dürfen nachgeladene Beiträge nicht die alte Sicht behalten.
  const page =
    more && more.source === data
      ? more.page
      : { items: data?.posts ?? [], next_cursor: data?.cursor ?? null };
  useEffect(() => {
    if (!data) return;
    const remember = () => {
      history.replaceState(
        { ...history.state, socialPosition: { count: page.items.length, y: window.scrollY } },
        '',
      );
    };
    window.addEventListener('pagehide', remember);
    return () => window.removeEventListener('pagehide', remember);
  }, [data, page.items.length]);
  useEffect(() => {
    if (!data) return;
    const position = history.state?.socialPosition;
    if (!position || !Number.isInteger(position.count) || !Number.isFinite(position.y)) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      let result = { items: data.posts, next_cursor: data.cursor };
      // Nie eine unbegrenzte Kette starten, etwa nach einer Änderung des Zugangs.
      if (position.count > result.items.length) setPending(true);
      try {
        for (let i = 0; i < 40 && result.next_cursor && result.items.length < position.count; i++) {
          result = await append(handle, result, signal);
          if (signal.aborted) return;
          setMore({ source: data, page: result });
        }
        requestAnimationFrame(() => {
          if (!signal.aborted) window.scrollTo(0, position.y);
        });
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setPending(false);
      }
    })();
    return () => controller.abort();
  }, [data, handle]);
  async function loadMore() {
    if (!page.next_cursor || !data || pending) return;
    setPending(true);
    setFailed(false);
    try {
      setMore({ source: data, page: await append(handle, page) });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return { posts: page.items, cursor: page.next_cursor, pending, failed, loadMore };
}
