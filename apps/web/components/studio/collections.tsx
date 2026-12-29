'use client';
import Image from 'next/image';
import type { PostDraft } from '@/lib/types';
import { CatalogMore, CatalogSearch, useCatalog } from '../area/catalog';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import styles from './collections.module.css';
import { FeatureOff } from './feature-off';
import { Thumb } from './post-parts';
import { Shell } from './shell';

export function Collections({ posts }: { posts: PostDraft[] }) {
  const messages = useMessages().studio;
  const t = messages.collection;
  const { data, open } = useArea();
  const list = useCatalog('/collections', { items: data.collections, next_cursor: data.collectionsCursor });
  const hasCollections = data.collections.length > 0;
  const postsById = new Map(posts.map((post) => [post.id, post]));
  return (
    <Shell view="collections">
      <FeatureOff feature="posts" />
      <section
        className={`scheme-light ${styles.hero}`}
        data-compact={hasCollections || undefined}
        aria-labelledby="collections-title"
      >
        <Image
          className={styles.photo}
          src="/sammlungen.webp"
          width={1659}
          height={948}
          sizes="(max-width: 720px) 100vw, (max-width: 1600px) 58vw, 920px"
          alt=""
          loading="eager"
        />
        <div className={styles.copy}>
          <h2 id="collections-title">
            {t.headline.start} <em>{t.headline.end}</em>
          </h2>
          {!hasCollections && <p>{t.intro}</p>}
          <button type="button" className="btn primary" onClick={() => open({ kind: 'collection', posts })}>
            <Icon name="plus" size={18} />
            {t.add}
          </button>
        </div>
      </section>
      {hasCollections && (
        <section className="panel spill" aria-label={messages.collections}>
          <CatalogSearch list={list} label={messages.collections} />
          <ul>
            {list.items.map((item) => {
              const cover = postsById.get(item.post_ids[0] ?? '');
              return (
                <li className="post-row" key={item.id}>
                  <button
                    type="button"
                    className="post-open"
                    onClick={() => open({ kind: 'collection', first: item, posts })}
                  >
                    {cover?.media.length ? (
                      <Thumb post={cover} />
                    ) : (
                      <span className="art">
                        <Icon name="collections" size={22} />
                      </span>
                    )}
                    <span className="post-info">
                      <strong>{item.title}</strong>
                      <small>
                        {t.kindShort[item.kind]} · {t.count(item.post_ids.length)}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <CatalogMore list={list} />
        </section>
      )}
    </Shell>
  );
}
