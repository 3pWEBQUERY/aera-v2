'use client';

import { useEffect, useState } from 'react';
import { useHydrated } from '../use-hydrated';
import styles from './ecosystem.module.css';
import portal from './sponsoring.module.css';

const storageKey = 'ovateo.sponsoring.brief.v1';
const fields = ['brand', 'goal', 'audience', 'deliverables', 'timing', 'budget', 'rights'] as const;
type Draft = Partial<Record<(typeof fields)[number], string>>;

export function Brief({ de }: { de: boolean }) {
  const ready = useHydrated();
  const [draft, setDraft] = useState<Draft>({});
  const [notice, setNotice] = useState('');
  const [stored, setStored] = useState(false);
  const [fallback, setFallback] = useState(false);
  const labels = de
    ? [
        'Marke oder Produkt',
        'Ziel der Kampagne',
        'Zielgruppe',
        'Formate und Inhalte',
        'Zeitraum',
        'Budget mit Währung',
        'Nutzungsrechte und Freigabe',
      ]
    : [
        'Brand or product',
        'Campaign goal',
        'Audience',
        'Formats and deliverables',
        'Timing',
        'Budget and currency',
        'Usage rights and approval',
      ];
  const hints = de
    ? [
        'Name der Marke',
        'Was soll die Kampagne erreichen?',
        'Wen möchtest du erreichen?',
        'Zum Beispiel ein Livestream und zwei Kurzvideos',
        'Veröffentlichung und Abgabetermin',
        'Zum Beispiel 1 500 CHF',
        'Wo und wie lange möchtest du die Inhalte nutzen?',
      ]
    : [
        'Brand name',
        'What should this campaign achieve?',
        'Who would you like to reach?',
        'For example, one live stream and two short videos',
        'Publishing date and deadline',
        'For example, CHF 1,500',
        'Where and for how long will you use the content?',
      ];
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      const restored: Draft = {};
      for (const key of fields)
        if (typeof parsed?.[key] === 'string') restored[key] = parsed[key].slice(0, 1200);
      setDraft(restored);
      setStored(true);
    } catch {
      /* Auch ohne Browserspeicher nutzbar. */
    }
  }, []);
  const lines = fields.flatMap((key, i) =>
    draft[key]?.trim() ? [labels[i] + '\n' + draft[key]!.trim()] : [],
  );
  const text = [de ? 'Kampagnenbriefing' : 'Campaign brief', ...lines].join('\n\n');
  function save(clear: boolean) {
    try {
      if (clear) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(draft));
      setStored(!clear);
      setNotice(
        clear
          ? de
            ? 'Entwurf gelöscht.'
            : 'Draft deleted.'
          : de
            ? 'In diesem Tab gespeichert.'
            : 'Saved in this tab.',
      );
    } catch {
      setNotice(de ? 'Der Browserspeicher ist nicht verfügbar.' : 'Browser storage is unavailable.');
    }
    if (clear) {
      setDraft({});
      setFallback(false);
    }
  }
  return (
    <details className={portal.brief} id="briefing">
      <summary>
        <span>{de ? 'Briefing vorbereiten' : 'Prepare a brief'}</span>
        <span className={portal.note}>
          {stored ? (de ? 'Entwurf in diesem Tab' : 'Draft in this tab') : de ? 'Für Marken' : 'For brands'}
        </span>
      </summary>
      <div className={styles.stack}>
        <p>
          {de
            ? 'Plane die Kampagne und kopiere den Text in deine Anfrage. Nur wenn du speicherst, bleibt der Entwurf in diesem Browser-Tab erhalten. Ovateo verschickt ihn nicht.'
            : 'Plan your campaign and copy the text into your request. Only saved drafts stay in this browser tab. Nothing is sent to a creator.'}
        </p>
        <div className={portal.form}>
          {fields.map((key, i) => {
            const props = {
              disabled: !ready,
              value: draft[key] ?? '',
              placeholder: hints[i],
              maxLength: 1200,
              autoComplete: 'off',
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                setDraft({ ...draft, [key]: e.target.value });
                setNotice(stored ? (de ? 'Ungespeicherte Änderungen' : 'Unsaved changes') : '');
                setFallback(false);
              },
            };
            return (
              <label className={styles.field} key={key}>
                {labels[i]}
                {['deliverables', 'rights'].includes(key) ? (
                  <textarea {...props} rows={3} />
                ) : (
                  <input {...props} />
                )}
              </label>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button
            className="btn primary"
            disabled={!lines.length}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setNotice(de ? 'Briefing kopiert.' : 'Brief copied.');
              } catch {
                setFallback(true);
                setNotice(de ? 'Bitte Text manuell kopieren.' : 'Please copy the text below.');
              }
            }}
          >
            {de ? 'Briefing kopieren' : 'Copy brief'}
          </button>
          <button className="btn" disabled={!lines.length} onClick={() => save(false)}>
            {de ? 'Im Tab speichern' : 'Save in tab'}
          </button>
          <button
            className="btn"
            disabled={!lines.length}
            onClick={() => {
              const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'Ovateo-Briefing.txt';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            {de ? 'Als Text laden' : 'Download text'} ↓
          </button>
          <button
            className="btn"
            disabled={!stored && !lines.length}
            onClick={() => {
              if (window.confirm(de ? 'Entwurf aus diesem Tab löschen?' : 'Delete the draft from this tab?'))
                save(true);
            }}
          >
            {de ? 'Löschen' : 'Delete'}
          </button>
        </div>
        <span role="status">{notice}</span>
        {fallback && (
          <textarea aria-label="Briefing" readOnly value={text} rows={8} onFocus={(e) => e.target.select()} />
        )}
      </div>
    </details>
  );
}
