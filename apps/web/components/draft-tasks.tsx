'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { GuardianStatus, User } from '@/lib/types';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { GuardianForm } from './onboarding/guardian-form';

/** Was vor der Veröffentlichung noch fehlt, soweit es sich heute schon erledigen lässt. */
export function DraftTasks({ user, consent }: { user: User; consent: GuardianStatus }) {
  const t = useMessages();
  const p = t.page;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const needsConsent = consent === 'required' || consent === 'requested' || consent === 'declined';
  const onlyPasskey = user.mfa_enabled && !user.mfa_methods.includes('totp');
  return (
    <section className="panel">
      <header>
        <h1>{p.readyTitle}</h1>
        <p className="sub">{!user.mfa_enabled || needsConsent ? p.readyLead : p.readyNothing}</p>
      </header>
      <ul className="rows inner">
        {(!user.mfa_enabled || onlyPasskey) && (
          <li className="between">
            <div>
              <strong>{onlyPasskey ? p.recovery : p.factor}</strong>
              <p className="sub">{onlyPasskey ? p.recoveryHint : p.factorHint}</p>
            </div>
            <a className="btn" href="/konto">
              {p.factorAction}
            </a>
          </li>
        )}
        {needsConsent && (
          <li className="between">
            <div>
              <strong>{p.consent}</strong>
              <p className="sub">
                {consent === 'requested'
                  ? p.consentRequested
                  : consent === 'declined'
                    ? p.consentDeclined
                    : p.consentRequired}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              {consent === 'requested' ? p.consentAction : p.consentAsk}
            </button>
          </li>
        )}
      </ul>
      {asking && (
        <Dialog title={p.consent} onClose={() => setAsking(false)}>
          <GuardianForm
            id="guardian-dialog"
            status={consent}
            onSent={() => {
              setAsking(false);
              router.refresh();
            }}
          >
            {({ pending }) => (
              <div className="actions">
                <button type="button" className="btn" onClick={() => setAsking(false)}>
                  {t.onboarding.close}
                </button>
                <button className="btn primary" aria-disabled={pending}>
                  {consent === 'requested' ? t.onboarding.guardianAgain : t.onboarding.guardianSend}
                </button>
              </div>
            )}
          </GuardianForm>
        </Dialog>
      )}
    </section>
  );
}
