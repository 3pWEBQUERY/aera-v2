'use client';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { carrySource, purchaseSource } from '@/lib/visit';

// Kein Besucherkennzeichen. Pro Creator und Tab bleibt nur der letzte Besuchstag.
function firstInTab(handle: string) {
  try {
    const key = 'social-visit:' + handle;
    const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
    if (sessionStorage.getItem(key) === day) return false;
    sessionStorage.setItem(key, day);
    return true;
  } catch {
    return undefined;
  }
}

/** Zählt den Aufruf einer Creator-Seite als Tageswert ohne Personenbezug (V-8, W-3). */
export function Visit({
  handle,
  postId,
  guest,
  page,
  slug,
  book,
}: {
  handle: string;
  postId?: string;
  guest?: boolean;
  page?: 'links' | 'football' | 'social';
  book?: string;
  /** Weitere Link-Seite. */
  slug?: string;
}) {
  useEffect(() => {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    // Neu laden und zurückgehen sind keine neuen Besuche.
    if (page === 'football') {
      // No URL, reader identity, tracking code, search term or private share token.
      if (navigation?.type === 'navigate')
        void api('POST', '/visits', { handle, page, book }).catch(() => {});
      return;
    }
    if (navigation?.type === 'navigate')
      void api('POST', '/visits', {
        handle,
        post_id: postId,
        first_in_tab: page === 'social' && guest ? firstInTab(handle) : undefined,
        page,
        slug,
        referrer: document.referrer || undefined,
        ...purchaseSource(),
      }).catch(() => {});

    const carry = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a');
      if (link && link.getAttribute('href') && !link.getAttribute('href')!.startsWith('#'))
        link.href = carrySource(link.href);
    };
    // «auxclick» ist der Klick mit der mittleren Taste.
    addEventListener('click', carry, true);
    addEventListener('auxclick', carry, true);
    return () => {
      removeEventListener('click', carry, true);
      removeEventListener('auxclick', carry, true);
    };
  }, [handle, postId, page, slug, book, guest]);
  return null;
}
