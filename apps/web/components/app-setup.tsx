'use client';
import { toDataURL } from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { MfaSetup } from '@/lib/types';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { useAction } from './use-action';

export function AppSetup({
  setup,
  onClose,
  onDone,
}: {
  setup: MfaSetup;
  onClose: () => void;
  onDone: () => void;
}) {
  const messages = useMessages();
  const t = messages.account;
  const { run, pending, error } = useAction();
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const key = new URL(setup.otpauth_url).searchParams.get('secret') ?? '';

  useEffect(() => {
    void toDataURL(setup.otpauth_url, { margin: 0, width: 344 }).then(setQr);
  }, [setup.otpauth_url]);

  return (
    <Dialog title={t.appTitle} onClose={onClose}>
      <p>{t.appScan}</p>
      {qr ? <img className="qr" src={qr} alt={t.appQr} /> : <div className="qr" />}
      <p className="sub">
        {t.appKey}
        <code className="key">{key.match(/.{1,4}/g)?.join(' ')}</code>
      </p>
      <div>
        <h3>{t.appRecovery}</h3>
        <p className="sub">{t.appRecoveryHint}</p>
      </div>
      <ul className="codes">
        {setup.recovery_codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <button
        type="button"
        className="btn"
        onClick={() =>
          void navigator.clipboard.writeText(setup.recovery_codes.join('\n')).then(() => setCopied(true))
        }
      >
        <span role="status">{copied ? t.copied : t.copy}</span>
      </button>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void run('confirm', async () => {
            await api('POST', '/me/mfa/confirm', { code: input.current?.value });
            onDone();
          }).then(() => input.current?.select());
        }}
      >
        <div className="field">
          <label htmlFor="app-code">{t.appCode}</label>
          <input
            id="app-code"
            ref={input}
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            aria-invalid={error !== ''}
            aria-describedby="app-code-error"
          />
          <p className="err" id="app-code-error" role="alert">
            {error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.appConfirm}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
