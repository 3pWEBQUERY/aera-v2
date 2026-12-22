'use client';
import Form from 'next/form';
import Link from 'next/link';
import { POST_FILTERS, type PostFilter } from '@/lib/post-filters';
import type { PostDraft } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { PostRow } from './post-parts';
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
        </div>
        {posts.length ? (
          <ul>
            {posts.map((post) => (
              <PostRow key={post.id} post={post} />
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
