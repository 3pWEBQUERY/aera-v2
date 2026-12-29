'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { api, ApiError } from '@/lib/api';
import { useArea } from '../area/area';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Shell } from './shell';

export type PilotStatus = {
  id: string | null;
  live: boolean;
  state: 'unavailable' | 'full' | 'open' | 'applied' | 'enrolled' | 'stopped';
};

export function PilotSignup({ status: { state, id, live } }: { status: PilotStatus }) {
  const { area, studio } = useMessages();
  const t = area.pilot;
  const {
    data: { creator },
    say,
  } = useArea();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [refreshing, start] = useTransition();
  const { run, pending, error, setError } = useAction();
  const busy = refreshing || !!pending;
  function save() {
    if (busy) return;
    void run('pilot', async () => {
      try {
        if (id) await api('DELETE', '/studio/pilot?id=' + id);
        else await api('POST', '/studio/pilot', { consent: true, live });
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
        setError(t.changed);
        setConfirm(false);
        start(() => router.refresh());
        return;
      }
      setConfirm(false);
      say(id ? t.removed : t.applied);
      start(() => router.refresh());
    });
  }
  return (
    <Shell view="start" title={t.title} back={{ href: '/studio', label: studio.start }}>
      <section className="panel" aria-labelledby="pilot-handle">
        <header>
          <h2 id="pilot-handle">@{creator.handle}</h2>
          {!live && state !== 'unavailable' && (
            <p className="sub">
              <strong>{t.practice}</strong>
            </p>
          )}
        </header>
        <div className="inner stack">
          <p role="status">{t[state]}</p>
          {state === 'open' && (
            <form
              className="stack"
              method="post"
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <p>{t.measure}</p>
              <label className="check">
                <input type="checkbox" name="consent" required />
                {t.consent}
              </label>
              <div className="actions">
                <button className="btn primary" aria-disabled={busy}>
                  {t.apply}
                </button>
              </div>
            </form>
          )}
          {id && (
            <div className="actions">
              <button
                type="button"
                className="btn"
                aria-disabled={busy}
                onClick={() => {
                  if (!busy) {
                    setError('');
                    setConfirm(true);
                  }
                }}
              >
                {t.withdraw}
              </button>
            </div>
          )}
          {error && !confirm && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Link href="/studio">{area.studio}</Link>
        </div>
      </section>
      {confirm && (
        <Dialog title={t.withdraw} onClose={() => !busy && setConfirm(false)}>
          <p>{t.confirm}</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="btn" type="button" disabled={busy} onClick={() => setConfirm(false)}>
              {area.cancel}
            </button>
            <button className="btn danger" type="button" aria-disabled={busy} onClick={save}>
              {t.remove}
            </button>
          </div>
        </Dialog>
      )}
    </Shell>
  );
}
