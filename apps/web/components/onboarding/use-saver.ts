'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Onboarding } from '@/lib/types';

type Status = 'saved' | 'saving' | 'error';
interface Draft {
  step: number;
  body: object;
}

/**
 * Sichert Eingaben im Hintergrund, nacheinander und immer nur den neuesten Stand (ON-7).
 * `settle` sichert sofort, was noch offen ist, und schlägt fehl, wenn das nicht geht.
 */
export function useSaver(onSaved: (step: number, data: Onboarding) => void) {
  const [status, setStatus] = useState<Status>('saved');
  const draft = useRef<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void>>(Promise.resolve());
  const saved = useRef(onSaved);
  useEffect(() => {
    saved.current = onSaved;
  });

  const saver = useMemo(() => {
    const send = async () => {
      const next = draft.current;
      if (!next) return;
      draft.current = null;
      try {
        const data = await api<Onboarding>('PUT', `/onboarding/steps/${next.step}?complete=false`, next.body);
        if (draft.current) return;
        setStatus('saved');
        saved.current(next.step, data);
      } catch (err) {
        // Der Stand bleibt vorgemerkt. Nächste Eingabe, «Weiter» oder «Zurück» versuchen es nochmals.
        draft.current ??= next;
        setStatus('error');
        throw err;
      }
    };
    const settle = () => {
      clearTimeout(timer.current);
      return (running.current = running.current.catch(() => {}).then(send));
    };
    return {
      later(step: number, body: object) {
        draft.current = { step, body };
        setStatus('saving');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void settle().catch(() => {}), 400);
      },
      settle,
      /** Verwirft, was offen ist, weil gleich der ganze Schritt gespeichert wird. */
      async discard() {
        clearTimeout(timer.current);
        draft.current = null;
        await running.current.catch(() => {});
        draft.current = null;
        setStatus('saved');
      },
    };
  }, []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (draft.current) event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);
  return { status, ...saver };
}
