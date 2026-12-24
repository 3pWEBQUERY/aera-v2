'use client';
import Form from 'next/form';
import Link from 'next/link';
import { useState } from 'react';
import { POST_FILTERS, type PostFilter } from '@/lib/post-filters';
import type { PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { CountsHead, PostRow } from './post-parts';
import { Shell } from './shell';

const PATH = '/studio/beitraege';

/** Alle Beiträge mit Filter, Suche und Archiv. Der Stand steht in der Adresse und übersteht das Neuladen. */
export function Posts({
  posts,
  filter,
  query,
  older,
  paged,
}: {
  posts: PostDraft[];
  filter: PostFilter;
  query: string;
  older: string | null;
  paged: boolean;
}) {
  const t = useMessages().studio;
  /** Ausgewählte Beiträge; null, solange niemand auswählt. */
  const [marked, setMarked] = useState<string[] | null>(null);
  const usable = posts.filter((post) => post.status !== 'blocked');
  // Filter und Seite können wechseln: Es zählt nur, was dasteht.
  const chosen = usable.filter((post) => marked?.includes(post.id));
  // Unter «Entwürfe» und «Geplant» gibt es nichts zu zählen.
  const counted = posts.some((post) => post.counts);
  const to = (params: { status?: PostFilter; suche?: string; cursor?: string }) => {
    const given = Object.entries(params).filter(([, value]) => value && value !== 'all') as [
      string,
      string,
    ][];
    return given.length ? `${PATH}?${new URLSearchParams(given)}` : PATH;
  };
  return (
    <Shell view="posts">
      <FeatureOff feature="posts" />
      <section className="panel spill" aria-label={t.posts}>
        <div className="topline">
          <nav className="segments scroll" aria-label={t.filter}>
            {POST_FILTERS.map((key) => (
              <Link
                key={key}
                href={to({ status: key, suche: query })}
                aria-current={key === filter ? 'page' : undefined}
              >
                {t.status[key]}
              </Link>
            ))}
          </nav>
          <Form action={PATH} role="search" className="search" key={`${filter} ${query}`}>
            {filter !== 'all' && <input type="hidden" name="status" value={filter} />}
            <input
              type="search"
              name="suche"
              aria-label={t.search}
              placeholder={t.search}
              maxLength={120}
              defaultValue={query}
            />
            <button className="icon-btn" aria-label={t.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </Form>
          {usable.length > 0 && (
            <button type="button" className="btn small" onClick={() => setMarked(marked ? null : [])}>
              {marked ? t.selectEnd : t.select}
            </button>
          )}
        </div>
        {counted && <CountsHead />}
        {posts.length ? (
          <ul className={counted ? 'counted' : undefined}>
            {posts.map((post) => (
              <PostRow
                key={post.id}
                post={post}
                counted={counted}
                {...(marked && {
                  selected: marked.includes(post.id),
                  onSelect: (on: boolean) =>
                    setMarked(on ? [...marked, post.id] : marked.filter((id) => id !== post.id)),
                })}
              />
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{query ? t.notFound(query) : t.none[filter]}</p>
            {query && (
              <Link className="btn small" href={PATH}>
                {t.showAll}
              </Link>
            )}
          </div>
        )}
        {marked && usable.length > 0 && (
          <SelectBar
            posts={chosen}
            all={chosen.length === usable.length}
            onAll={(on) => setMarked(on ? usable.map((post) => post.id) : [])}
            onDone={() => setMarked(null)}
          />
        )}
      </section>
      {(older || paged) && (
        <nav className="pager" aria-label={t.posts}>
          {paged && (
            <Link className="btn" href={to({ status: filter, suche: query })}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={to({ status: filter, suche: query, cursor: older })}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
    </Shell>
  );
}

/** Bleibt beim Blättern in der Liste sichtbar. */
function SelectBar({
  posts,
  all,
  onAll,
  onDone,
}: {
  posts: PostDraft[];
  all: boolean;
  onAll: (on: boolean) => void;
  onDone: () => void;
}) {
  const t = useMessages().studio;
  const { open } = useArea();
  return (
    <div className="select-bar" role="group" aria-label={t.selectBar}>
      <span role="status">{t.selected(posts.length)}</span>
      <button type="button" className="btn small" onClick={() => onAll(!all)}>
        {all ? t.selectNone : t.selectAll}
      </button>
      <button
        type="button"
        className="btn small primary"
        disabled={!posts.length}
        onClick={() => open({ kind: 'bulk', posts, onDone })}
      >
        {t.selectEdit}
      </button>
    </div>
  );
}
