'use client';
import { useState, useEffect } from 'react';
import type { PublicPart } from '@aera/core/group-seal';
import { api } from '@/lib/api';
import { unreadPath, hasUnread, type Side, type InboxPage } from '@/lib/inbox';
import { useRealtime } from '@/lib/realtime';

/** Ob im Postfach etwas Ungelesenes liegt, laufend nachgeführt. */
export function useUnread(side: Side, initial: boolean, on = true) {
  useEffect(() => {
    if (!window.isSecureContext || !crypto.subtle) return;
    // Der öffentliche Kontoschlüssel muss bereits vor der ersten eingehenden Nachricht vorliegen.
    void api<{ owner: string; key: PublicPart | null }>('GET', '/inbox/key')
      .then(async ({ owner, key }) => {
        // A normal page visit must not displace an existing phone or browser.
        // An unused, inaccessible key is handled automatically when opening the inbox or a chat.
        if (key === null) await (await import('@/lib/inbox-identity')).prepareInbox(owner, null);
      })
      .catch(() => {}); // Im Gespräch mit sichtbarer Fehlerbehandlung erneut versuchen.
  }, []);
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
