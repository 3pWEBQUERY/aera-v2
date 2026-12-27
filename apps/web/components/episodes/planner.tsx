'use client';
import { useState } from 'react';
import type { Field, Reading } from '@aera/core/episodes';
import type { SavedGuide } from '@aera/core/ecosystem';
import { api, ApiError } from '@/lib/api';
import { useLocale } from '../i18n';
import { useHydrated } from '../use-hydrated';
import styles from './episodes.module.css';

const prompt: Record<Field, [string, string]> = {
  gaming: ['Meine Strategie für die nächste Runde', 'My strategy for the next round'],
  beauty: ['Farbton, Produkte und Alternativen', 'Shades, products and alternatives'],
  fitness: ['Gewicht, Wiederholungen und Pausen', 'Weight, reps and rest intervals'],
  cooking: ['Ersatz für Zutaten und eigene Varianten', 'Substitutions and variations'],
  music: ['Lieblingstracks und Ideen für die Setlist', 'Favourite tracks and set list ideas'],
  podcast: ['Zeitmarken und offene Fragen', 'Timestamps and questions'],
  photo: ['Brennweite, Blende und Licht', 'Focal length, aperture and lighting'],
  art: ['Material und Farbmischungen', 'Materials and colour mixes'],
  travel: ['Anreise, Reservierungen und Budget', 'Travel, reservations and budget'],
  dev: ['Version, offene Punkte und Tests', 'Version, issues and tests'],
};

export function Planner({
  data,
  login,
  done,
  servings,
  pass,
  onSaved,
}: {
  data: Reading;
  login: string | null;
  done: number[];
  servings: number;
  pass: string;
  onSaved: (progress: SavedGuide) => void;
}) {
  const { episode: item, challenge, progress } = data;
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [base, setBase] = useState(progress);
  const [date, plan] = useState(base?.planned_on ?? '');
  const [note, write] = useState(base?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const changed =
    !base ||
    base.changed ||
    note.trim() !== base.note ||
    date !== (base.planned_on ?? '') ||
    base.servings !== servings ||
    done.length !== base.done.length ||
    done.some((i) => !base.done.includes(i));
  const stale = (progress?.revision ?? 0) > (base?.revision ?? 0);
  async function save() {
    setBusy(true);
    fail('');
    try {
      const result = await api<{ progress: SavedGuide }>('POST', '/episodes/progress', {
        id: item.id,
        version: item.version,
        revision: base?.revision ?? 0,
        planned_on: date || null,
        note,
        done,
        servings,
      });
      setBase(result.progress);
      onSaved(result.progress);
    } catch (e) {
      fail(
        e instanceof ApiError && e.status === 409
          ? de
            ? 'Ein anderer Stand wurde gespeichert. Kopiere deine Notiz und lade die Seite neu.'
            : 'A newer version exists. Copy your note and reload.'
          : de
            ? 'Speichern fehlgeschlagen. Bitte erneut versuchen.'
            : 'Could not save. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.card}>
      {challenge && (
        <div className={styles.stack}>
          <div className={styles.row}>
            <strong>{de ? 'Community-Ziel' : 'Community goal'}</strong>
            <b>
              {challenge.count} / {challenge.goal}
            </b>
          </div>
          <progress
            aria-label={de ? 'Gemeinsamer Fortschritt' : 'Community progress'}
            value={Math.min(challenge.goal, challenge.count)}
            max={challenge.goal}
          />
          <small>
            {challenge.count >= challenge.goal
              ? de
                ? 'Ziel erreicht!'
                : 'Goal reached!'
              : de
                ? 'Jede vollständig abgehakte und gespeicherte Liste zählt einmal.'
                : 'Each saved, completed checklist counts once.'}
          </small>
        </div>
      )}
      {login ? (
        <a
          className="bbtn line"
          href={login + encodeURIComponent('#plan=' + [item.version, servings, ...done].join('.'))}
        >
          {de ? 'Anmelden und im Fan-Pass speichern' : 'Sign in to save to your Fan Pass'}
        </a>
      ) : (
        <>
          <div className={styles.row}>
            <h2>{de ? 'Mein Fan-Pass' : 'My Fan Pass'}</h2>
            <a href={pass}>{de ? 'Zum Plan' : 'View planner'} ↗</a>
          </div>
          {base?.changed && (
            <strong>
              {de
                ? 'Die Anleitung wurde geändert. Bitte prüfe die Schritte noch einmal.'
                : 'The guide has changed. Please review the steps again.'}
            </strong>
          )}
          <label>
            {de ? 'Geplant für' : 'Planned for'}
            <input
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={date}
              onChange={(e) => plan(e.target.value)}
            />
          </label>
          <label>
            {de ? 'Private Notiz' : 'Private note'}
            <textarea
              rows={2}
              value={note}
              maxLength={500}
              placeholder={prompt[item.content.field][de ? 0 : 1]}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <small>
            {de
              ? 'Nur du siehst deine Notiz und dein Datum. Creator sehen, wie viele Personen gespeichert und abgeschlossen haben.'
              : 'Only you see your notes and dates. Creators see totals for saves and completions.'}
          </small>
          <div className={styles.actions}>
            <button className="bbtn" disabled={!ready || busy || !changed || stale} onClick={save}>
              {de ? 'Im Fan-Pass speichern' : 'Save to Fan Pass'}
            </button>
            <span role="status">{!changed ? (de ? 'Gespeichert' : 'Saved') : busy ? '…' : ''}</span>
          </div>
          {(error || stale) && (
            <span role="alert">
              {error || (de ? 'Neuere Version vorhanden.' : 'Newer version available.')}{' '}
              <button className="btn" onClick={() => location.reload()}>
                {de ? 'Neu laden' : 'Reload'}
              </button>
            </span>
          )}
        </>
      )}
    </div>
  );
}
