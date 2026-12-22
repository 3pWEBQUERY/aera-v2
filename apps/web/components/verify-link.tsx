'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { confirmPath, REQUESTED_KEY } from '@/lib/paths';
import type { User } from '@/lib/types';
import { useMessages } from './i18n';
import { useAction } from './use-action';

const VALID_FOR = 15 * 60_000;

/**
 * Löst den Link ein. Programme, die E-Mails prüfen, öffnen Links oft vorab. Von selbst geschieht darum nur etwas,
 * wenn dieser Browser den Link angefordert hat; sonst braucht es einen Klick.
 */
export function VerifyLink({ next }: { next: string }) {
  const t = useMessages();
  const { run, pending, error } = useAction();
  const token = useRef('');
  const [automatic, setAutomatic] = useState(true);

  function verify() {
    return run('verify', async () => {
      const user = await api<User>('POST', '/auth/email-link/verify', { token: token.current });
      localStorage.removeItem(REQUESTED_KEY);
      location.replace(user.mfa_required ? confirmPath(next) : next);
      // Bis die nächste Seite steht, bleibt die Schaltfläche gesperrt.
      await new Promise(() => {});
    });
  }

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    token.current = location.hash.slice(1);
    // Das Token soll nicht im Verlauf stehen bleiben.
    history.replaceState(null, '', location.pathname + location.search);
    if (Date.now() - Number(localStorage.getItem(REQUESTED_KEY) ?? 0) < VALID_FOR) void verify();
    else setAutomatic(false);
  }, []);

  if (error) {
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {t.link.failed}
        </h1>
        <p className="lead" role="alert">
          {error}
        </p>
        <Link className="btn primary" href={`/anmelden?weiter=${encodeURIComponent(next)}`}>
          {t.link.again}
        </Link>
      </>
    );
  }
  return (
    <>
      <h1>{t.link.title}</h1>
      <p className="lead">{t.link.lead}</p>
      <button
        type="button"
        className="btn primary"
        aria-disabled={automatic || pending !== null}
        onClick={verify}
      >
        {t.link.confirm}
      </button>
    </>
  );
}
