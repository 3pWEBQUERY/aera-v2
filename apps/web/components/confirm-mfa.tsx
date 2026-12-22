'use client';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { signInWithPasskey } from '@/lib/passkeys';
import { useMessages } from './i18n';
import { KeyIcon } from './icons';
import { useAction } from './use-action';

export function ConfirmMfa({
  next,
  hasApp,
  hasPasskey,
}: {
  next: string;
  hasApp: boolean;
  hasPasskey: boolean;
}) {
  const t = useMessages();
  const { run, pending, error, setError } = useAction();
  const [recovery, setRecovery] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <h1>{t.mfa.title}</h1>
      <p className="lead">{!hasApp ? t.mfa.leadPasskey : recovery ? t.mfa.leadRecovery : t.mfa.leadCode}</p>
      {hasApp && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void run('code', async () => {
              await api('POST', '/auth/mfa/verify', { code: input.current?.value });
              location.assign(next);
            }).then(() => input.current?.select());
          }}
        >
          <div className="field">
            <label htmlFor="code">{recovery ? t.mfa.recoveryCode : t.mfa.code}</label>
            <input
              key={String(recovery)}
              id="code"
              ref={input}
              required
              autoFocus
              autoComplete={recovery ? 'off' : 'one-time-code'}
              inputMode={recovery ? 'text' : 'numeric'}
              autoCapitalize="none"
              spellCheck={false}
              maxLength={recovery ? 20 : 6}
              aria-invalid={error !== ''}
              aria-describedby="code-error"
            />
            <p className="err" id="code-error" role="alert">
              {error}
            </p>
          </div>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.mfa.confirm}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setRecovery(!recovery);
              setError('');
            }}
          >
            {recovery ? t.mfa.useApp : t.mfa.useRecovery}
          </button>
        </form>
      )}
      {hasPasskey && (
        <div className="stack">
          <button
            type="button"
            className={hasApp ? 'btn' : 'btn primary'}
            aria-disabled={pending !== null}
            onClick={() =>
              run('passkey', async () => {
                await signInWithPasskey();
                location.assign(next);
              })
            }
          >
            <KeyIcon />
            {t.mfa.passkey}
          </button>
          {!hasApp && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      <button
        type="button"
        className="btn quiet"
        onClick={() =>
          run('out', async () => {
            await api('POST', '/auth/sign-out');
            location.assign('/anmelden');
          })
        }
      >
        {t.mfa.signOut}
      </button>
    </>
  );
}
