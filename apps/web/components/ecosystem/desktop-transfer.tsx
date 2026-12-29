'use client';

import { useState } from 'react';
import { CREATOR_TYPES, CURRENCIES } from '@aera/core/onboarding';
import { type Draft, sponsorPrice } from '@/lib/sponsoring';
import {
  briefFile,
  campaignFile,
  openCampaignFile,
  openBriefFile,
  sponsorSizeLimit,
} from '@/lib/sponsor-desktop';
import styles from './ecosystem.module.css';

type Props = { de: boolean; newCampaign?: boolean; draft?: Draft; edit?: (draft: Draft) => void };

export function DesktopTransfer({ de, draft, edit, newCampaign }: Props) {
  const [message, setMessage] = useState('');
  const failure = de
    ? 'Bitte prüfe die Datei oder die Angaben im Entwurf.'
    : 'Check the file or the details in the draft.';
  return (
    <details className={styles.stack}>
      <summary>{de ? 'Mit Ovateo für Mac öffnen' : 'Open in Ovateo for Mac'}</summary>
      <small>
        {de
          ? 'Die Datei enthält deinen Entwurf im Klartext. Speichere sie nur an einem privaten Ort und öffne sie per Doppelklick auf dem Mac. Dabei wird nichts veröffentlicht.'
          : 'The file contains your draft in plain text. Save it somewhere private and double-click it on your Mac. This does not publish anything.'}
      </small>
      <div className={styles.actions}>
        <button
          type="button"
          className="btn"
          onClick={(event) => {
            setMessage('');
            try {
              const contents = draft
                ? briefFile(draft)
                : campaignFile(new FormData(event.currentTarget.form!), sponsorPrice);
              if (
                !window.confirm(
                  de
                    ? 'Privaten Entwurf unverschlüsselt speichern?'
                    : 'Save the private draft without encryption?',
                )
              )
                return;
              const url = URL.createObjectURL(new Blob([contents], { type: 'application/octet-stream' }));
              try {
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = 'Ovateo.ovateobrief';
                anchor.click();
              } finally {
                setTimeout(() => URL.revokeObjectURL(url), 1500);
              }
            } catch {
              setMessage(failure);
            }
          }}
        >
          {de ? 'Mac-Datei sichern' : 'Save Mac file'}
        </button>
        {(edit || newCampaign) && (
          <label className={styles.field}>
            {de ? 'Entwurf vom Mac laden' : 'Load draft from Mac'}
            <input
              type="file"
              accept=".ovateobrief"
              onChange={async (event) => {
                const form = event.currentTarget.form;
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                setMessage('');
                try {
                  if (file.size > sponsorSizeLimit) throw Error('size');
                  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
                  if (edit) {
                    const data = openBriefFile(text, CREATOR_TYPES);
                    if (
                      window.confirm(
                        de
                          ? 'Aktuelles Briefing im Formular ersetzen?'
                          : 'Replace the current brief in this form?',
                      )
                    )
                      edit(data);
                  } else if (form && newCampaign && form.isConnected) {
                    const { values, exclusive } = openCampaignFile(text, CREATOR_TYPES, CURRENCIES);
                    const inputs = Object.entries(values).map(([key, value]) => {
                      const control = form.elements.namedItem(key);
                      if (!(
                        control instanceof HTMLInputElement ||
                        control instanceof HTMLTextAreaElement ||
                        control instanceof HTMLSelectElement
                      ))
                        throw Error('form');
                      return { control, value };
                    });
                    const check = form.elements.namedItem('exclusive');
                    if (!(check instanceof HTMLInputElement)) throw Error('form');
                    if (
                      !window.confirm(
                        de
                          ? 'Angaben im neuen Kampagnenformular ersetzen?'
                          : 'Replace the current fields in the new campaign form?',
                      )
                    )
                      return;
                    for (const { control, value } of inputs) control.value = value;
                    check.checked = exclusive;
                  }
                } catch {
                  setMessage(failure);
                }
              }}
            />
          </label>
        )}
      </div>
      {message && <p role="alert">{message}</p>}
    </details>
  );
}
