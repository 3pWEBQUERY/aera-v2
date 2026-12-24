'use client';
import { useId, useState } from 'react';
import { api, apiAsVisitor, ApiError } from '@/lib/api';
import { useMessages } from './i18n';
import { useAction } from './use-action';

/** Warteliste einer Aktion. Angemeldete stehen mit einem Klick darauf, alle anderen bestätigen ihre Adresse. */
export function WaitlistForm({
  handle,
  slug,
  signedIn,
  joined,
}: {
  handle: string;
  slug: string;
  signedIn: boolean;
  joined: boolean;
}) {
  const t = useMessages().campaign;
  const id = useId();
  const [state, setState] = useState<'open' | 'joined' | 'confirm' | 'left'>(joined ? 'joined' : 'open');
  /** Wer nur mit einem Kauf angemeldet ist, muss seine Adresse trotzdem bestätigen. */
  const [asksEmail, setAsksEmail] = useState(!signedIn);
  const [wrong, setWrong] = useState(false);
  const { run, pending, error } = useAction();
  const path = `/creators/${handle}/campaigns/${slug}/waitlist`;

  if (state === 'confirm' || state === 'joined')
    return (
      <section className="offer" aria-live="polite">
        <h2 tabIndex={-1} ref={(el) => (joined ? undefined : el?.focus())}>
          {state === 'joined' ? t.joined : t.check}
        </h2>
        <p>{state === 'joined' ? t.joinedText : t.checkText}</p>
        {state === 'joined' && (
          <button
            type="button"
            className="btn small"
            aria-disabled={pending !== null}
            onClick={() =>
              void run('leave', async () => {
                await api('DELETE', path);
                setState('left');
              })
            }
          >
            {t.leave}
          </button>
        )}
        <p className="err" role="alert">
          {error}
        </p>
      </section>
    );
  return (
    <form
      className="offer"
      noValidate
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        const field = event.currentTarget.elements.namedItem('email') as HTMLInputElement | null;
        const refuse = () => {
          setWrong(true);
          field?.focus();
        };
        if (field && (!field.value.trim() || !field.checkValidity())) return refuse();
        void run('join', async () => {
          try {
            const body = field ? { email: field.value.trim() } : {};
            const { status } = await (asksEmail
              ? apiAsVisitor<{ status: 'joined' | 'confirm' }>(path, body)
              : api<{ status: 'joined' | 'confirm' }>('POST', path, body));
            setState(status);
          } catch (err) {
            if (!(err instanceof ApiError) || !err.fields.email) throw err;
            if (field) refuse();
            else setAsksEmail(true);
          }
        });
      }}
    >
      <h2 id={`${id}-title`}>{t.waitTitle}</h2>
      {state === 'left' && <p role="status">{t.left}</p>}
      <p>{t.waitText}</p>
      {asksEmail && (
        <div className="field">
          <label htmlFor={`${id}-email`}>{t.email}</label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={wrong}
            aria-describedby={`${id}-error`}
            onChange={() => setWrong(false)}
          />
          <p className="err" id={`${id}-error`}>
            {wrong && t.emailInvalid}
          </p>
        </div>
      )}
      <button className="bbtn" aria-disabled={pending !== null}>
        {t.join}
      </button>
      <p className="err" role="alert">
        {error}
      </p>
    </form>
  );
}
