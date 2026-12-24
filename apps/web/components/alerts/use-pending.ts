'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import type { PendingStreamMessage } from '@/lib/types';
import { useAction } from '../use-action';

/** So oft fragt eine offene Seite nach neuen Nachrichten. */
const CHECK_MS = 4000;

/**
 * Hält die Liste der wartenden Nachrichten aktuell. Entschiedenes verschwindet sofort; hat jemand anders schneller
 * entschieden, ist das kein Fehler.
 */
export function usePending(
  initial: PendingStreamMessage[],
  load: () => Promise<PendingStreamMessage[]>,
  send: (id: string, approve: boolean) => Promise<unknown>,
  { active, onError }: { active: boolean; onError?: (err: unknown) => void },
) {
  const [items, setItems] = useState(initial);
  const decided = useRef(new Set<string>());
  const latest = useRef({ load, onError });
  latest.current = { load, onError };
  const { run, error } = useAction();

  const check = useCallback(async () => {
    try {
      const next = await latest.current.load();
      setItems(next.filter((item) => !decided.current.has(item.id)));
    } catch (err) {
      latest.current.onError?.(err);
    }
  }, []);
  useEffect(() => {
    if (!active) return;
    void check();
    // Die Moderation hat die Seite oft neben dem Stream offen; im Hintergrund genügt die nächste Rückkehr.
    const visible = () => document.visibilityState === 'visible' && void check();
    const timer = setInterval(visible, CHECK_MS);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [active, check]);

  const decide = (id: string, approve: boolean) =>
    run(id, async () => {
      try {
        await send(id, approve);
      } catch (err) {
        if (!(err instanceof ApiError && err.code === 'already_decided')) throw err;
      }
      decided.current.add(id);
      setItems((old) => old.filter((item) => item.id !== id));
    });
  return { items, decide, error };
}
