'use client';
import { useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { errorText } from '@/messages';
import { useMessages } from './i18n';

/**
 * Führt eine Aktion aus und hält Zustand und Fehlertext. Ein zweiter Klick während der Ausführung bleibt ohne Wirkung;
 * die Schaltfläche behält dabei den Fokus (aria-disabled statt disabled).
 */
export function useAction() {
  const t = useMessages();
  const running = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function run(name: string, action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setPending(name);
    setError('');
    try {
      await action();
    } catch (err) {
      if (!(err instanceof ApiError)) console.error(err);
      setError(errorText(t, err instanceof ApiError ? err.code : 'internal_error'));
    } finally {
      running.current = false;
      setPending(null);
    }
  }
  return { run, pending, error, setError };
}
