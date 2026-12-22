'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { UNREAD_PATH } from '@/lib/inbox';
import { useRealtime } from '@/lib/realtime';
import type { Conversation, Page } from '@/lib/types';
import { useArea } from '../area/area';

/** Ob im Postfach des Creators etwas Ungelesenes liegt, laufend nachgeführt. */
export function useUnread(initial: boolean) {
  const on = useArea().data.features.some((f) => f.key === 'inbox' && f.enabled);
  const [unread, setUnread] = useState(initial);
  useRealtime(() => {
    api<Page<Conversation>>('GET', UNREAD_PATH).then(
      ({ items }) => setUnread(items.length > 0),
      // Der Punkt ist nur ein Hinweis; die nächste Meldung versucht es wieder.
      () => {},
    );
  }, on);
  return on && unread;
}
