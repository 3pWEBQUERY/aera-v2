'use client';

import { Sponsorship } from '@/components/sponsorship';
import type { CSSProperties, ReactNode } from 'react';
import { previewLink } from './preview-link';
import { formatLocale } from '@aera/core/translation';
import type { Block, Destination } from '@aera/core/website';
import { cardImagePath } from '@/lib/images';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './post-card.module.css';

export function PostCard({
  b,
  d,
  href,
  navigate,
  discussion,
  fallback,
}: {
  b: Block;
  d: Destination;
  href: string;
  navigate?: (key: string, tag?: string, comments?: boolean) => void;
  discussion: boolean;
  fallback?: ReactNode;
}) {
  const { area, comments, site } = useMessages();
  const locale = formatLocale(useLocale());
  const count = (n: number) =>
    n < 1000 ? n : n.toLocaleString(locale, { notation: 'compact', maximumSignificantDigits: 2 });
  const featured = b.kind === 'post';
  const numeric = b.dateStyle === 'numeric' || (!featured && !b.postStyle && !b.dateStyle);
  const date = b.meta !== false && (numeric ? d.desc : (d.dateLabel ?? d.desc));
  const image = b.showImage !== false && cardImagePath(d);
  const excerpt = !d.locked && b.showExcerpt !== false && d.excerpt;
  const likes = !d.locked && b.showLikes !== false ? d.likes : undefined;
  const replies = !d.locked && discussion && b.showComments !== false ? d.comments : undefined;

  const title = d.title || area.untitled;

  return (
    <div
      className={styles.card}
      data-layout={featured ? 'featured' : b.view}
      data-side={b.side}
      data-background={b.cardBackground || undefined}
      style={
        {
          '--post-title': b.postTitleSize && b.postTitleSize + 'px',
          '--post-lines': b.excerptLines ?? 2,
          '--post-radius': (b.imageRadius ?? 9) + 'px',
          '--post-ratio': b.ratio === 'square' ? '1' : b.ratio === 'portrait' ? '4 / 5' : '16 / 9',
        } as CSSProperties
      }
    >
      <div className={styles.surface}>
        {image ? <img className={styles.image} src={image} alt="" loading="lazy" /> : fallback}
        <div className={styles.copy}>
          <a className="ow-card" href={href} {...previewLink(d.key, navigate)}>
            <Sponsorship name={d.sponsor_name} />
            <strong>{title}</strong>
            {excerpt && <span className={styles.excerpt}>{excerpt}</span>}
            {date && (
              <span className={styles.detail} title={d.desc}>
                {date}
              </span>
            )}
            {d.locked && (
              <span className={styles.detail}>
                <Icon name="lock" size={16} />
                {site.locked}
              </span>
            )}
            {likes !== undefined && (
              <span className={styles.detail}>
                <Icon name="heart" />
                {count(likes)}
                <span className="vh"> {comments.reactions}</span>
              </span>
            )}
          </a>
          {replies !== undefined && (
            <a
              className={styles.detail}
              href={href + '#kommentare'}
              aria-label={replies ? `${comments.title(0)} ${count(replies)}` : comments.send}
              aria-description={title}
              {...previewLink(d.key, navigate && ((key) => navigate(key, undefined, true)))}
            >
              <Icon name="comment" />
              {replies > 0 && count(replies)}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
