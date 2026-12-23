'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useMessages } from './i18n';
import { useAction } from './use-action';

interface Payout {
  creator_name: string;
  status: 'requirements_due' | 'verifying' | 'active';
}

const KEY = 'guardian-payout';
const focus = (el: HTMLElement | null) => el?.focus();

/**
 * Seite hinter dem Link zur Auszahlung. Das Token steht hinter # und bleibt für die Rückkehr von Stripe in diesem
 * Tab gespeichert, damit es weder Stripe noch ein Server-Log erreicht.
 */
export function GuardianPayout() {
  const t = useMessages().guardian.payout;
  const [token, setToken] = useState('');
  const [payout, setPayout] = useState<Payout | null>(null);
  const [invalid, setInvalid] = useState(false);
  const { run, pending, error } = useAction();

  useEffect(() => {
    const value = location.hash.slice(1) || sessionStorage.getItem(KEY) || '-';
    setToken(value);
    void run('load', async () => {
      try {
        setPayout(await api<Payout>('POST', '/guardian-payouts/view', { token: value }));
        sessionStorage.setItem(KEY, value);
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'link_invalid') throw err;
        setInvalid(true);
      }
    });
    // Einmal beim Öffnen des Links.
  }, []);

  const start = () =>
    run('start', async () => {
      const { url } = await api<{ url: string }>('POST', '/guardian-payouts/link', { token });
      location.assign(url);
      await new Promise(() => {});
    });

  if (!payout && !invalid) {
    return error ? (
      <p className="err" role="alert">
        {error}
      </p>
    ) : (
      <p className="lead" role="status">
        {t.loading}
      </p>
    );
  }
  const [title, lead] = !payout
    ? [t.invalidTitle, t.invalidLead]
    : {
        requirements_due: [t.title(payout.creator_name), t.lead],
        verifying: [t.waitTitle, t.waitLead],
        active: [t.doneTitle, t.doneLead],
      }[payout.status];
  return (
    <>
      <h1 tabIndex={-1} ref={focus}>
        {title}
      </h1>
      <p className="lead">{lead}</p>
      {payout?.status === 'requirements_due' && (
        <ul className="facts">
          {t.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {payout && payout.status !== 'active' && (
        <div className="stack">
          <button
            type="button"
            className={payout.status === 'verifying' ? 'btn' : 'btn primary'}
            aria-disabled={pending !== null}
            onClick={start}
          >
            {payout.status === 'verifying' ? t.check : t.start}
          </button>
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      )}
    </>
  );
}
