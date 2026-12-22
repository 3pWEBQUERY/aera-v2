'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { GuardianConsent, GuardianStatus } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';

/**
 * Anfrage an die gesetzliche Vertretung (ON-9). Zeigt eine laufende Anfrage und kann sie erneut oder an eine
 * andere Person schicken. Die Schaltflächen liefert der Rahmen: `id` verbindet sie mit dem Formular.
 */
export function GuardianForm({
  id,
  status,
  onSent,
  children,
}: {
  id: string;
  status: GuardianStatus;
  onSent: (request: GuardianConsent) => void;
  children?: (state: { pending: boolean }) => React.ReactNode;
}) {
  const t = useMessages();
  const o = t.onboarding;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const { run, pending, error } = useAction();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (status === 'required') return;
    let current = true;
    api<GuardianConsent>('GET', '/creators/me/guardian-consent')
      .then((known) => {
        if (!current) return;
        setName((value) => value || known.guardian_name);
        setEmail((value) => value || known.guardian_email);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [status]);

  function fail(next: typeof errors) {
    setErrors(next);
    form.current?.querySelector<HTMLInputElement>(next.name ? '#guardian-name' : '#guardian-email')?.focus();
  }

  return (
    <form
      id={id}
      ref={form}
      className="stack wide"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const next = {
          ...(!name.trim() && { name: o.guardianNameMissing }),
          ...(!/^\S+@\S+\.\S+$/.test(email.trim()) && { email: t.signIn.emailInvalid }),
        };
        if (Object.keys(next).length) return fail(next);
        setErrors({});
        void run('send', async () => {
          const body = { guardian_name: name.trim(), guardian_email: email.trim() };
          try {
            await api('POST', '/creators/me/guardian-consent', body);
          } catch (err) {
            if (err instanceof ApiError && err.fields.guardian_email) {
              return fail({
                email: err.fields.guardian_email === 'own_email' ? o.guardianOwn : t.signIn.emailInvalid,
              });
            }
            throw err;
          }
          onSent(body);
        });
      }}
    >
      {status === 'requested' && name && <p className="notice good">{o.guardianSent(name, email)}</p>}
      <div className="field">
        <label htmlFor="guardian-name">{o.guardianName}</label>
        <input
          id="guardian-name"
          maxLength={80}
          autoComplete="off"
          value={name}
          onChange={({ target }) => setName(target.value)}
          aria-invalid={Boolean(errors.name)}
          aria-describedby="guardian-name-error"
        />
        <p className="err" id="guardian-name-error">
          {errors.name}
        </p>
      </div>
      <div className="field">
        <label htmlFor="guardian-email">{o.guardianEmail}</label>
        <input
          id="guardian-email"
          type="email"
          autoComplete="off"
          value={email}
          onChange={({ target }) => setEmail(target.value)}
          aria-invalid={Boolean(errors.email)}
          aria-describedby="guardian-email-error"
        />
        <p className="err" id="guardian-email-error">
          {errors.email}
        </p>
      </div>
      <div className="note">
        <strong>{o.guardianInfoTitle}</strong>
        <p className="sub">{o.guardianInfo}</p>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      {children?.({ pending: pending !== null })}
    </form>
  );
}
