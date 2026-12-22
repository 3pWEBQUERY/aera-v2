'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { signInWithPasskey } from '@/lib/passkeys';
import { REQUESTED_KEY } from '@/lib/paths';
import type { Providers } from '@/lib/types';
import { errorText } from '@/messages';
import { useMessages } from './i18n';
import { AppleIcon, GoogleIcon, KeyIcon } from './icons';
import { MeasureConsent } from './measure-consent';
import { useAction } from './use-action';

interface Props {
  creator?: boolean;
  providers: Providers;
  next: string;
  failure?: string;
  sentByProvider: boolean;
}

export function SignIn({ creator = false, providers, next, failure, sentByProvider }: Props) {
  const t = useMessages();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sent, setSent] = useState(sentByProvider);
  const [resent, setResent] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { run, pending, error, setError } = useAction();

  async function sendLink(to: string) {
    await api('POST', '/auth/email-link', { email: to, redirect_path: next });
    localStorage.setItem(REQUESTED_KEY, String(Date.now()));
    setSent(true);
  }

  if (sent) {
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {t.sent.title}
        </h1>
        <p className="lead">{t.sent.lead(email.trim())}</p>
        <div className="stack">
          {email && (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() => {
                setResent(false);
                void run('again', async () => {
                  await sendLink(email.trim());
                  setResent(true);
                });
              }}
            >
              {t.sent.again}
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSent(false);
              setResent(false);
              setError('');
              router.replace(
                location.pathname +
                  (next === (creator ? '/start' : '/konto') ? '' : `?weiter=${encodeURIComponent(next)}`),
              );
            }}
          >
            {t.sent.other}
          </button>
          <p role="status">{resent && t.sent.done}</p>
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      </>
    );
  }

  const start = (provider: string) =>
    `/v1/auth/oauth/${provider}/start?redirect_path=${encodeURIComponent(next)}`;
  return (
    <>
      <h1>{creator ? t.signIn.creatorTitle : t.signIn.title}</h1>
      <p className="lead">{creator ? t.signIn.creatorLead : t.signIn.lead}</p>
      {failure && (
        <p className="notice" role="alert">
          {errorText(t, failure)}
        </p>
      )}
      <div className="stack" style={{ gap: 10 }}>
        {/* Eigene Adresse, aber keine Seite der App: Hier braucht es einen echten Seitenwechsel. */}
        {providers.apple && (
          <a className="btn" href={start('apple')}>
            <AppleIcon />
            {t.signIn.apple}
          </a>
        )}
        {providers.google && (
          <a className="btn" href={start('google')}>
            <GoogleIcon />
            {t.signIn.google}
          </a>
        )}
        <button
          type="button"
          className="btn"
          aria-disabled={pending !== null}
          onClick={() =>
            run('passkey', async () => {
              await signInWithPasskey();
              location.assign(next);
            })
          }
        >
          <KeyIcon />
          {t.signIn.passkey}
        </button>
      </div>
      <div className="or">{t.signIn.or}</div>
      <form
        className="stack"
        noValidate
        // Als action statt onSubmit: So merkt sich React auch ein Absenden, bevor die Seite auf Eingaben reagiert.
        // Der Browser lüde sie sonst neu, ohne Link und ohne das Ziel nach der Anmeldung.
        action={(form) => {
          const entered = String(form.get('email')).trim();
          setEmail(entered);
          setError('');
          const ok = /^\S+@\S+\.\S+$/.test(entered);
          setInvalid(!ok);
          if (ok) void run('email', () => sendLink(entered));
          else input.current?.focus();
        }}
      >
        <div className="field">
          <label htmlFor="email">{t.signIn.email}</label>
          <input
            id="email"
            name="email"
            ref={input}
            type="email"
            autoComplete="email"
            placeholder={t.signIn.emailPlaceholder}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid}
            aria-describedby="email-error"
          />
          <p className="err" id="email-error" role="alert">
            {invalid ? t.signIn.emailInvalid : error}
          </p>
        </div>
        <button className="btn primary" aria-disabled={pending !== null}>
          {t.signIn.send}
        </button>
      </form>
      {creator && <MeasureConsent initial={false} />}
      <small>{t.signIn.age}</small>
    </>
  );
}
