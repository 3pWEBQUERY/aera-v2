'use client';

import type { Destination } from '@aera/core/website';
import { lazy, Suspense } from 'react';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { clubCopy, type ClubProps } from './social-club-model';
import styles from './social-club.module.css';

const LiveClub = lazy(() => import('./social-club-live'));

/** Die Rollenansicht bekommt ausschliesslich die bereits gefilterten Ziele aus der Vorschau.
 * Kein Zugriff auf die Sitzung des Creators, keine Anfragen an das öffentliche Forum. */
export function SocialClub({
  preview,
  targets,
  navigate,
  ...props
}: ClubProps & {
  preview?: boolean;
  targets: Destination[];
  navigate?: (key: string) => void;
}) {
  const { board, handle } = props;
  const t = useMessages();
  const copy = clubCopy[useLocale()];
  const threads =
    preview && !board.locked
      ? targets.filter((item) => item.key.startsWith('thread:') && item.parents?.includes(board.key))
      : [];
  return (
    <section className={`forum ${styles.club}`} aria-label={copy.title}>
      {preview ? (
        <>
          <header className={styles.heading}>
            <h2>{board.title}</h2>
            <small>{copy.preview}</small>
          </header>
          {board.locked ? (
            <p className={styles.row}>
              <Icon name="lock" size={18} />
              {t.forum.gate.read}
            </p>
          ) : (
            <>
              {board.desc && <p>{board.desc}</p>}
              {!threads.length && <p>{t.forum.empty}</p>}
              {threads.map((thread) => (
                <button
                  key={thread.key}
                  type="button"
                  className={styles.preview}
                  disabled={thread.locked || !navigate}
                  onClick={() => navigate?.(thread.key)}
                >
                  {thread.title}
                  <Icon name={thread.locked ? 'lock' : 'forth'} size={18} />
                </button>
              ))}
            </>
          )}
        </>
      ) : (
        <Suspense fallback={<p role="status">{copy.loading}</p>}>
          <LiveClub key={`${handle}-${board.key}-${!!board.locked}`} {...props} />
        </Suspense>
      )}
    </section>
  );
}
