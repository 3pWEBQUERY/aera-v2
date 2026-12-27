'use client';

import type { CommunityPanel } from '@aera/core/episode-panel';
import { Qr, useSource, useTransparentPage } from './signal';
import styles from './community-panel.module.css';

async function readPanel(handle: string, signal: AbortSignal): Promise<CommunityPanel | null> {
  const response = await fetch('/v1/episodes/panel?handle=' + encodeURIComponent(handle), {
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return null;
  return (await response.json()).panel;
}

type Theme = { de: boolean; light: boolean };

export function CommunityOverlay({ handle, de, light }: Theme & { handle: string }) {
  useTransparentPage();
  const panel = useSource(handle, true, readPanel);
  return <div className={styles.source}>{panel && <Panel panel={panel} de={de} light={light} />}</div>;
}

export function Panel({ panel, de, light }: Theme & { panel: CommunityPanel }) {
  const poll = panel.mode === 'poll' ? panel : null;
  const goal = panel.mode === 'goal' ? panel : null;
  const total = poll?.choices.reduce((sum, choice) => sum + choice.votes, 0) ?? 0;
  const number = new Intl.NumberFormat(de ? 'de-CH' : 'en');
  const cta = poll
    ? poll.closed
      ? de
        ? 'Zum Ergebnis'
        : 'See results'
      : de
        ? 'Jetzt abstimmen'
        : 'Vote now'
    : goal
      ? de
        ? 'Mitmachen'
        : 'Join in'
      : de
        ? 'Zur Folge'
        : 'Open episode';
  const label = poll
    ? poll.closed
      ? de
        ? 'Ergebnis'
        : 'Results'
      : de
        ? 'Abstimmung'
        : 'Poll'
    : goal
      ? de
        ? 'Community-Ziel'
        : 'Community goal'
      : de
        ? 'Live-Folge'
        : 'Live episode';
  return (
    <div className={styles.frame} lang={de ? 'de' : 'en'}>
      <div key={panel.id + panel.mode} className={styles.panel} data-light={light} data-mode={panel.mode}>
        <div className={styles.main}>
          <div className={styles.top}>
            <span className={styles.label}>
              <svg
                aria-hidden="true"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M3 10v4M9 4v16M15 7v10M21 10v4" />
              </svg>
              {label}
            </span>
            <span className={styles.handle}>@{panel.handle}</span>
          </div>
          <div className={styles.title}>{poll?.question ?? panel.title}</div>
          {poll && (
            <>
              <div className={styles.answers} data-single={poll.choices.length <= 3}>
                {poll.choices.map(({ label, votes }, i) => {
                  const share = total ? Math.round((votes / total) * 100) : 0;
                  return (
                    <div className={styles.answer} key={i}>
                      <i style={{ width: share + '%' }} />
                      <span>{label}</span>
                      <b>{share}%</b>
                    </div>
                  );
                })}
              </div>
              <div className={styles.summary}>
                {number.format(total)}{' '}
                {de ? (total === 1 ? 'Stimme' : 'Stimmen') : total === 1 ? 'vote' : 'votes'}
                {poll.closed && (de ? ' · Beendet' : ' · Closed')}
              </div>
            </>
          )}
          {goal && (
            <div className={styles.progress}>
              <div>
                <b>
                  {number.format(goal.count)} / {number.format(goal.goal)}
                </b>
                <span>
                  {goal.count >= goal.goal
                    ? de
                      ? 'Ziel erreicht!'
                      : 'Goal reached!'
                    : de
                      ? 'Abschlüsse'
                      : 'Completions'}
                </span>
              </div>
              <div className={styles.track}>
                <i style={{ width: Math.min(100, (100 * goal.count) / goal.goal) + '%' }} />
              </div>
            </div>
          )}
          {!poll && !goal && (
            <div className={styles.summary}>{de ? 'Scannen und live mitmachen' : 'Scan to join live'}</div>
          )}
        </div>
        <div className={styles.side}>
          <div className={styles.tile}>
            <Qr key={panel.url} url={panel.url} className={styles.code} />
          </div>
          <b>{cta}</b>
          {panel.sponsor && (
            <div className={styles.partner}>
              {de ? 'Werbung' : 'Ad'} · <bdi>{panel.sponsor}</bdi>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
