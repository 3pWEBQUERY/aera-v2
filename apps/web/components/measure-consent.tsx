'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { PRIVACY_VERSION } from '@/lib/paths';
import { useMessages } from './i18n';
import { useAction } from './use-action';

/** Freiwillige Einwilligung in die Messung (ON-11). Gilt sofort, ohne eigene Schaltfläche zum Speichern. */
export function MeasureConsent({ initial }: { initial: boolean }) {
  const t = useMessages().measure;
  const [checked, setChecked] = useState(initial);
  const { run, error } = useAction();
  return (
    <div>
      <label className="check">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            const analytics = event.target.checked;
            void run('measure', async () => {
              setChecked(analytics);
              try {
                await api('PUT', '/privacy-consent', { analytics, policy_version: PRIVACY_VERSION });
              } catch (err) {
                setChecked(!analytics);
                throw err;
              }
            });
          }}
        />
        <span>
          <strong>{t.title}</strong>
          <small>{t.text}</small>
        </span>
      </label>
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}
