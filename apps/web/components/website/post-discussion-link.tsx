'use client';
import type { ReactElement } from 'react';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './post-discussion-link.module.css';

/** Beide Ziele bleiben echte, getrennte Links. Ein Slider zählt das Paar als eine Karte. */
export function PostDiscussionLink({
  children,
  title,
  count,
  navigate,
  row,
}: {
  children: ReactElement<{ href: string; 'data-preview-key'?: string }>;
  title: string;
  count: number;
  navigate?: (key: string, tag?: string, comments?: boolean) => void;
  row?: boolean;
}) {
  const t = useMessages().comments;
  const label = count ? t.title(count) : t.send;
  const key = children.props['data-preview-key'];
  return (
    <div className={row ? styles.row : styles.card}>
      {children}
      <a
        className={styles.link}
        href={children.props.href + '#kommentare'}
        aria-description={title}
        data-preview-key={key}
        onClick={(e) => {
          if (
            !navigate ||
            !key ||
            e.defaultPrevented ||
            e.button !== 0 ||
            e.metaKey ||
            e.ctrlKey ||
            e.shiftKey ||
            e.altKey
          )
            return;
          e.preventDefault();
          navigate(key, undefined, true);
        }}
      >
        <Icon name="comment" size={17} />
        <span>{label}</span>
      </a>
    </div>
  );
}
