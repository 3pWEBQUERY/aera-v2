'use client';
import { useState } from 'react';
import type { Desk, Episode } from '@aera/core/episodes';
import { panelUrl, panelView, type PanelCommand, type PanelMode } from '@aera/core/episode-panel';
import { Panel } from './community-panel';
import { useLocale } from '../i18n';
import styles from './episodes.module.css';

export function Copy({ address, label }: { address: string; label: string }) {
  const [state, setState] = useState('');
  const de = useLocale() === 'de';
  return (
    <div className={styles.row}>
      <input readOnly aria-label={label} value={address} onFocus={(e) => e.target.select()} />
      <button
        className="btn"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setState(de ? 'Kopiert' : 'Copied');
          } catch {
            setState(de ? 'Bitte manuell kopieren' : 'Copy manually');
          }
          setTimeout(() => setState(''), 2500);
        }}
      >
        {state || label}
      </button>
    </div>
  );
}

export function CommunityConsole({
  desk,
  item,
  origin,
  busy,
  send,
}: {
  desk: Desk;
  item?: Episode;
  origin: string;
  busy: boolean;
  send: (command: PanelCommand) => void;
}) {
  const de = useLocale() === 'de';
  const [german, language] = useState(de);
  const [light, theme] = useState(false);
  const [choice, choose] = useState<PanelMode | null>(null);
  const state = desk.panel?.id === item?.id ? desk.panel : null;
  const options: Record<PanelMode, string> = de
    ? { episode: 'Folge', poll: 'Abstimmung', goal: 'Community-Ziel' }
    : { episode: 'Episode', poll: 'Poll', goal: 'Community goal' };
  const choices: PanelMode[] = ['episode'];
  if (item?.content.question) choices.push('poll');
  if (state?.challenge) choices.push('goal');
  const mode =
    choice && choices.includes(choice)
      ? choice
      : state?.mode && choices.includes(state.mode)
        ? state.mode
        : 'episode';
  const preview =
    item?.published && !item.ended && panelView(mode, item, state?.challenge ?? null, desk.handle, desk.url);
  const target =
    state && item?.live ? { id: item.id, version: item.version, revision: state.revision } : null;
  const enabled = desk.online && desk.stream;
  const active = enabled && state?.mode && choices.includes(state.mode) ? options[state.mode] : null;
  const address = panelUrl(origin, desk.handle, german, light);
  return (
    <section id="community-overlay" className={styles.card} aria-labelledby="source-title">
      <div className={styles.row}>
        <h2 id="source-title">Community in OBS</h2>
        <strong role="status">
          {active
            ? (de ? 'Auf Sendung · ' : 'On air · ') + active
            : desk.panel && !state
              ? de
                ? 'Andere Folge live'
                : 'Another episode is live'
              : de
                ? 'Ausgeblendet'
                : 'Hidden'}
        </strong>
      </div>
      {preview && (
        <>
          <div className={styles.row}>
            <b>{de ? 'Vorschau' : 'Preview'}</b>
            <div className={styles.actions}>
              {choices.map((key) => (
                <button
                  className={mode === key ? 'btn primary' : 'btn'}
                  type="button"
                  key={key}
                  aria-pressed={mode === key}
                  onClick={() => choose(key)}
                >
                  {options[key]}
                </button>
              ))}
            </div>
          </div>
          <Panel panel={preview} de={german} light={light} />
          {target ? (
            <div className={styles.actions}>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !enabled || state?.mode === mode}
                onClick={() => send({ ...target, action: 'display', mode })}
              >
                {de ? 'Vorschau senden' : 'Put preview on air'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !state?.mode}
                onClick={() => send({ ...target, action: 'display', mode: null })}
              >
                {de ? 'Community ausblenden' : 'Hide community'}
              </button>
              {item?.content.question && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !enabled}
                  onClick={() => send({ ...target, action: 'voting', closed: !item.content.closed })}
                >
                  {item.content.closed
                    ? de
                      ? 'Abstimmung wieder öffnen'
                      : 'Reopen poll'
                    : de
                      ? 'Abstimmung schliessen'
                      : 'Close poll'}
                </button>
              )}
            </div>
          ) : (
            <p>
              {de
                ? 'Die Vorschau ist privat. Starte die Live-Regie, um sie zu senden.'
                : 'Your preview is private. Start the session to put it on air.'}
            </p>
          )}
        </>
      )}
      {!preview && (
        <p>
          {de
            ? 'Wähle eine veröffentlichte Folge für die Vorschau.'
            : 'Choose a published episode to preview.'}
        </p>
      )}
      {!state?.challenge && (
        <small>
          {de
            ? 'Das Community-Ziel erscheint bei laufenden Folgen mit Schritten und einem aktiven Ziel. '
            : 'Community goals are available during live episodes with steps and an active target. '}
          <a href="/studio/erweiterungen">{de ? 'Ziel einrichten' : 'Set a goal'} ↗</a>
        </small>
      )}
      <div className={styles.sub}>
        <b>{de ? 'Browserquelle für OBS und Streamlabs' : 'OBS and Streamlabs browser source'}</b>
        <p>
          {de
            ? 'Füge die Adresse als eigene Quelle mit 960 × 420 Pixeln hinzu. Sprache und Design gelten für diese Adresse. Die Shop-Quelle läuft unabhängig weiter.'
            : 'Add this address as a separate 960 × 420 browser source. Language and theme apply to this address. The shop source runs independently.'}
        </p>
        <div className={styles.fields}>
          <label>
            {de ? 'Sprache in OBS' : 'OBS language'}
            <select value={german ? 'de' : 'en'} onChange={(e) => language(e.target.value === 'de')}>
              <option value="de">Deutsch</option>
              <option value="en">English</option>
            </select>
          </label>
          <label>
            {de ? 'Design in OBS' : 'OBS theme'}
            <select value={light ? 'light' : 'dark'} onChange={(e) => theme(e.target.value === 'light')}>
              <option value="dark">{de ? 'Dunkel' : 'Dark'}</option>
              <option value="light">{de ? 'Hell' : 'Light'}</option>
            </select>
          </label>
        </div>
        <Copy
          key={address}
          address={address}
          label={de ? 'Community-Quelle kopieren' : 'Copy community source'}
        />
      </div>
    </section>
  );
}
