'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { unreadPath, type Side } from '@/lib/inbox';
import { useRealtime } from '@/lib/realtime';
import type { Conversation, Page } from '@/lib/types';

/** Ob im Postfach etwas Ungelesenes liegt, laufend nachgeführt. */
export function useUnread(side: Side, initial: boolean, on = true) {
  const [unread, setUnread] = useState(initial);
  useRealtime(() => {
    api<Page<Conversation>>('GET', unreadPath(side)).then(
      ({ items }) => setUnread(items.length > 0),
      // Der Punkt ist nur ein Hinweis; die nächste Meldung versucht es wieder.
      () => {},
    );
  }, on);
  return on && unread;
}
