'use client';
import { useEffect } from 'react';
import { api } from '@/lib/api';

/** Zählt den Aufruf einer Seite, ohne etwas im Browser zu speichern. */
export function Visit({ handle, postId }: { handle: string; postId?: string }) {
  useEffect(() => {
    const source = new URLSearchParams(location.search).get('utm_source')?.slice(0, 200);
    api('POST', '/visits', {
      path: `/c/${handle}`,
      referrer: document.referrer.slice(0, 2000) || undefined,
      utm: source ? { source } : undefined,
      post_id: postId,
    }).catch(() => {
      // Ein verlorener Aufruf stört niemanden.
    });
  }, [handle, postId]);
  return null;
}
