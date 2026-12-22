'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useMessages } from './i18n';
import { useAction } from './use-action';

interface Request {
  creator_name: string;
  handle: string;
  terms_url: string;
}

/** Seite hinter dem Link an die gesetzliche Vertretung. Das Token steht hinter # und erreicht so keinen Server-Log. */
export function GuardianDecision({ host }: { host: string }) {
  const t = useMessages().guardian;
  const [token, setToken] = useState('');
  const [request, setRequest] = useState<Request | null>(null);
  const [ended, setEnded] = useState<'invalid' | 'declined' | 'checking' | null>(null);
  const { run, pending, error } = useAction();

  useEffect(() => {
    const value = location.hash.slice(1);
    setToken(value);
    void run('load', async () => {
      try {
        setRequest(await api<Request>('POST', '/guardian-consents/view', { token: value || '-' }));
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'link_invalid') throw err;
        setEnded('invalid');
      }
    });
    // Einmal beim Öffnen des Links.
  }, []);

  const decide = (decision: 'grant' | 'decline') =>
    run(decision, async () => {
      const result = await api<{ identity_check_url: string | null }>('POST', '/guardian-consents/decide', {
        token,
        decision,
      });
      if (decision === 'decline') return setEnded('declined');
      if (!result.identity_check_url) return setEnded('checking');
      location.assign(result.identity_check_url);
      await new Promise(() => {});
    });

  if (ended) {
    const [title, lead] = {
      invalid: [t.failed, t.failedLead],
      declined: [t.declinedTitle, t.declinedLead],
      checking: [t.checkTitle, t.checkLead],
    }[ended];
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {title}
        </h1>
        <p className="lead">{lead}</p>
      </>
    );
  }
  if (!request) {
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
  return (
    <>
      <h1>{t.title(request.creator_name)}</h1>
      <p className="lead">{t.lead(`${request.handle}.${host}`)}</p>
      <ul className="facts">
        {t.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
        <li>
          <a href={request.terms_url} target="_blank" rel="noreferrer">
            {t.terms}
          </a>
        </li>
      </ul>
      <p className="sub">{t.identity}</p>
      <div className="stack">
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() => decide('grant')}
        >
          {t.grant}
        </button>
        <button
          type="button"
          className="btn"
          aria-disabled={pending !== null}
          onClick={() => decide('decline')}
        >
          {t.decline}
        </button>
        <p className="err" role="alert">
          {error}
        </p>
      </div>
    </>
  );
}
