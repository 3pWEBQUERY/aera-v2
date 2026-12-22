'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

export type SaveStatus = 'saved' | 'saving' | 'error';

/**
 * Sichert Eingaben im Hintergrund, nacheinander und immer nur den neuesten Stand. `settle` sichert sofort, was noch
 * offen ist, und schlägt fehl, wenn das nicht geht. `isLatest` sagt nach dem Senden, ob seither etwas dazukam.
 */
export function useAutosave<T>(send: (draft: T, isLatest: () => boolean) => Promise<unknown>, delay = 400) {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const draft = useRef<{ value: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });

  const saver = useMemo(() => {
    const flush = async () => {
      const next = draft.current;
      if (!next) return;
      draft.current = null;
      try {
        await latest.current(next.value, () => draft.current === null);
        if (!draft.current) setStatus('saved');
      } catch (err) {
        // Der Stand bleibt vorgemerkt. Die nächste Eingabe oder settle versucht es nochmals.
        draft.current ??= next;
        setStatus('error');
        throw err;
      }
    };
    const settle = () => {
      clearTimeout(timer.current);
      return (running.current = running.current.catch(() => {}).then(flush));
    };
    return {
      later(value: T) {
        draft.current = { value };
        setStatus('saving');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void settle().catch(() => {}), delay);
      },
      settle,
      /** Verwirft, was offen ist. */
      async discard() {
        clearTimeout(timer.current);
        draft.current = null;
        await running.current.catch(() => {});
        draft.current = null;
        setStatus('saved');
      },
    };
  }, [delay]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (draft.current) event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => {
      removeEventListener('beforeunload', warn);
      // Beim Wechsel der Ansicht geht nichts verloren.
      void saver.settle().catch(() => {});
    };
  }, [saver]);
  return { status, ...saver };
}
