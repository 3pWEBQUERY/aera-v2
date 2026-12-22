'use client';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useMessages } from './i18n';
import { useAction } from './use-action';

/** Seite hinter dem Link zum Abmelden. Erst der Knopf meldet ab, denn Virenfilter öffnen Links von selbst. */
export function Unsubscribe() {
  const t = useMessages().unsubscribe;
  const [ended, setEnded] = useState<'done' | 'failed' | null>(null);
  const { run, pending, error } = useAction();
  const leave = () =>
    run('leave', async () => {
      try {
        // Das Token steht hinter # und erreicht so keinen Server-Log.
        await api('POST', '/email-unsubscribe', { token: location.hash.slice(1) || '-' });
        setEnded('done');
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'link_invalid') throw err;
        setEnded('failed');
      }
    });

  if (ended) {
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {t[ended]}
        </h1>
        <p className="lead">{ended === 'done' ? t.doneLead : t.failedLead}</p>
      </>
    );
  }
  return (
    <>
      <h1>{t.title}</h1>
      <p className="lead">{t.lead}</p>
      <div className="stack">
        <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={leave}>
          {t.action}
        </button>
        <p className="err" role="alert">
          {error}
        </p>
      </div>
    </>
  );
}
