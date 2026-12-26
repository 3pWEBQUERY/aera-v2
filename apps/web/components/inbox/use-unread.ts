'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { unreadPath, hasUnread, type Side, type InboxPage } from '@/lib/inbox';
import { useRealtime } from '@/lib/realtime';

/** Ob im Postfach etwas Ungelesenes liegt, laufend nachgeführt. */
export function useUnread(side: Side, initial: boolean, on = true) {
  const [unread, setUnread] = useState(initial);
  useRealtime(() => {
    api<InboxPage>('GET', unreadPath(side)).then(
      (page) => setUnread(hasUnread(page)),
      // Der Punkt ist nur ein Hinweis; die nächste Meldung versucht es wieder.
      () => {},
    );
  }, on);
  return on && unread;
}
