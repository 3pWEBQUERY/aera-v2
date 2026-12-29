'use client';
import type { ReactNode } from 'react';
import { previewLink } from './preview-link';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './post-discussion-link.module.css';

/** Beide Ziele bleiben echte, getrennte Links. Ein Slider zählt das Paar als eine Karte. */
export function PostDiscussionLink({
  children,
  href,
  targetKey,
  title,
  count,
  navigate,
  row,
}: {
  children: ReactNode;
  href: string;
  targetKey: string;
  title: string;
  count: number;
  navigate?: (key: string, tag?: string, comments?: boolean) => void;
  row?: boolean;
}) {
  const t = useMessages().comments;
  const label = count ? t.title(count) : t.send;
  return (
    <div className={row ? styles.row : styles.card}>
      {children}
      <a
        className={styles.link}
        href={href + '#kommentare'}
        aria-description={title}
        {...previewLink(targetKey, navigate && ((key) => navigate(key, undefined, true)))}
      >
        <Icon name="comment" size={17} />
        <span>{label}</span>
      </a>
    </div>
  );
}
