'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type MouseEvent } from 'react';
import { apiAsVisitor } from '@/lib/api';
import { openSignInPopup } from '@/lib/sign-in-popup';
import { signInWithPasskey } from '@/lib/passkeys';
import { JOIN_PATH, REQUESTED_KEY } from '@/lib/paths';
import type { Providers } from '@/lib/types';
import { errorText } from '@/messages';
import { useLocale, useMessages } from './i18n';
import { Trap } from './trap';
import { AppleIcon, GoogleIcon, KeyIcon } from './icons';
import { MeasureConsent } from './measure-consent';
import { useAction } from './use-action';

interface Props {
  /** Anmelden, als Mitglied registrieren oder eine eigene Seite beginnen. */
  mode: 'signIn' | 'member' | 'creator';
  providers: Providers;
  next: string;
  failure?: string;
  sentByProvider: boolean;
}

export function SignIn({ mode, providers, next, failure, sentByProvider }: Props) {
  const t = useMessages();
  const de = useLocale() === 'de';
  const context = next.startsWith('/kooperationen?neu=1')
    ? de
      ? 'Melde dich an, um deine Kampagne als privaten Entwurf zu bearbeiten.'
      : 'Sign in to work on your private campaign draft.'
    : next.startsWith('/studio/erweiterungen?bereich=sponsoring')
      ? de
        ? 'Melde dich an, um dein Media-Kit einzurichten.'
        : 'Sign in to set up your media kit.'
      : null;
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sent, setSent] = useState(sentByProvider);
  const [resent, setResent] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { run, pending, error, setError } = useAction();

  async function sendLink(to: string, website?: string) {
    await apiAsVisitor('/auth/email-link', { email: to, redirect_path: next, website });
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
              const url = new URL(location.href);
              for (const key of ['gesendet', 'fehler']) url.searchParams.delete(key);
              router.replace(url.pathname + url.search);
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

  const [title, lead] = {
    signIn: [t.signIn.title, t.signIn.lead],
    member: [t.signIn.memberTitle, t.signIn.memberLead],
    creator: [t.signIn.creatorTitle, t.signIn.creatorLead],
  }[mode];
  const start = (provider: string) =>
    `/v1/auth/oauth/${provider}/start?redirect_path=${encodeURIComponent(next)}`;
  const inPopup = (provider: string) => (event: MouseEvent) => {
    // Mit Zusatztaste gewählt, soll der Link einen Tab öffnen wie jeder andere.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (openSignInPopup(`${start(provider)}&popup=1`)) event.preventDefault();
  };
  return (
    <>
      {mode !== 'signIn' && (
        <nav className="segments join-as" aria-label={t.signIn.joinAs}>
          <Link href={JOIN_PATH} replace aria-current={mode === 'member' ? 'page' : undefined}>
            {t.signIn.asMember}
          </Link>
          <Link href="/registrieren" replace aria-current={mode === 'creator' ? 'page' : undefined}>
            {t.signIn.asCreator}
          </Link>
        </nav>
      )}
      <h1>{title}</h1>
      <p className="lead">{context ?? lead}</p>
      {failure && (
        <p className="notice" role="alert">
          {errorText(t, failure)}
        </p>
      )}
      <div className="stack" style={{ gap: 10 }}>
        {/* Eigene Adresse, aber keine Seite der App: Hier braucht es einen echten Seitenwechsel. */}
        {providers.apple && (
          <a className="btn" href={start('apple')} onClick={inPopup('apple')}>
            <AppleIcon />
            {t.signIn.apple}
          </a>
        )}
        {providers.google && (
          <a className="btn" href={start('google')} onClick={inPopup('google')}>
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
          if (ok) void run('email', () => sendLink(entered, String(form.get('website') || '') || undefined));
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
        <Trap />
        <button className="btn primary" aria-disabled={pending !== null}>
          {t.signIn.send}
        </button>
      </form>
      {mode === 'creator' && <MeasureConsent initial={false} />}
      <small>
        {t.signIn.age} {t.signIn.legal[0]}
        <Link href="/nutzungsbedingungen">{t.signIn.legal[1]}</Link>
        {t.signIn.legal[2]}
        <Link href="/datenschutz">{t.signIn.legal[3]}</Link>
        {t.signIn.legal[4]}
      </small>
    </>
  );
}
