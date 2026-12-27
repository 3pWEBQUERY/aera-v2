'use client';
import { useState } from 'react';
import { fields, goals, starter, type Blueprint } from '@aera/core/episodes';
import { api } from '@/lib/api';
import { brandColors } from '@/lib/color';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { formats, goalsText } from './formats';
import styles from './episodes.module.css';

export function Template({ current }: { current: Blueprint | null }) {
  const de = useLocale() === 'de';
  const t = useMessages().onboarding;
  const { data, refresh, say } = useArea();
  const [plan, choose] = useState<Blueprint>(current ?? { field: 'gaming', goal: 'stream' });
  const [appearance, style] = useState(false);
  const [busy, saving] = useState(false);
  const [error, setError] = useState(false);
  const { features, theme } = starter(plan);
  const added = features.filter((feature) => !data.features.some((f) => f.enabled && f.key === feature));
  const f = formats(de)[plan.field];
  async function apply() {
    if (
      !confirm(
        de
          ? 'Vorlage jetzt anwenden? Änderungen auf veröffentlichten Seiten sind sofort sichtbar.'
          : 'Apply this template? Changes to published pages are immediately visible.',
      )
    )
      return;
    saving(true);
    setError(false);
    try {
      await api('POST', '/episodes/template', { blueprint: plan, appearance });
      say(de ? 'Vorlage angewendet' : 'Template applied');
      refresh();
    } catch {
      setError(true);
    } finally {
      saving(false);
    }
  }
  return (
    <details className={styles.card}>
      <summary>{de ? 'Seitenvorlage anwenden' : 'Apply page template'}</summary>
      <div className={styles.stack}>
        <div className={styles.columns}>
          <label>
            {de ? 'Branche' : 'Industry'}
            <select
              value={plan.field}
              onChange={(e) => choose({ ...plan, field: e.target.value as Blueprint['field'] })}
            >
              {fields.map((k) => (
                <option key={k} value={k}>
                  {formats(de)[k].name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {de ? 'Ziel' : 'Goal'}
            <select
              value={plan.goal}
              onChange={(e) => choose({ ...plan, goal: e.target.value as Blueprint['goal'] })}
            >
              {goals.map((k) => (
                <option key={k} value={k}>
                  {goalsText(de)[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          className={styles.sample + ' scheme-' + theme.mode + ' font-' + theme.font}
          style={brandColors(theme.color)}
        >
          <small>
            {data.creator.name} · {f.series}
          </small>
          <h2>{f.example}</h2>
          <span>{de ? 'Zur Folge' : 'View episode'} ↗</span>
        </div>
        <p>
          {added.length
            ? (de ? 'Wird aktiviert · ' : 'Will enable · ') + added.map((k) => t.features[k][0]).join(' · ')
            : de
              ? 'Alle benötigten Funktionen sind aktiv.'
              : 'All required tools are already enabled.'}
        </p>
        <small>
          {de
            ? 'Vorhandene Inhalte und Funktionen bleiben erhalten. Die Branche ist für neue Folgen vorausgewählt.'
            : 'Existing content and features are kept. New episodes start with this format.'}
        </small>
        <label className={styles.check}>
          <input type="checkbox" checked={appearance} onChange={(e) => style(e.target.checked)} />
          {de ? 'Auch Farben, Schrift und Seitenlayout ersetzen' : 'Also replace colors, font and layout'}
        </label>
        {error && (
          <p role="alert">
            {de ? 'Vorlage konnte nicht übernommen werden.' : 'Could not apply this template.'}
          </p>
        )}
        <button type="button" className="btn primary" disabled={busy} onClick={() => void apply()}>
          {de ? 'Vorlage übernehmen' : 'Apply template'}
        </button>
      </div>
    </details>
  );
}
