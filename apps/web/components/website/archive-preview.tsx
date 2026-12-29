import { useEffect, useState, type ReactNode } from 'react';
import type { Destination, PublishedWebsite } from '@aera/core/website';
import { api } from '@/lib/api';
import { archiveRequest, type ArchiveResults, type ArchiveSelection } from '@/lib/post-archive';
import type { PublicPage } from '@/lib/types';
import { GiftSpotlight } from './gift-spotlight';
import { PostArchive } from './post-archive';

/** Die bereits geprüften Ziele bleiben die einzige Navigation im Editor. */
export function ArchivePreview({
  original,
  display,
  role,
  tag,
  search,
  onSearch,
  title,
  resolve,
  navigate,
  children,
}: {
  original: PublicPage;
  display: Pick<PublishedWebsite, 'site' | 'targets'>;
  role?: string;
  tag?: string;
  search: string;
  onSearch: (s: string) => void;
  title: string;
  resolve: (d: Destination) => string;
  navigate: (key: string) => void;
  children: (rows?: string[]) => ReactNode;
}) {
  const { site, targets } = display;
  const [selection, set] = useState<ArchiveSelection>({ sort: original.theme.post_display.sort });
  const [cursor, go] = useState('');
  const [result, show] = useState<ArchiveResults & { path: string }>();
  const [failed, fail] = useState(false);
  const params = new URLSearchParams({
    ...archiveRequest(selection),
    limit: String(original.theme.post_display.per_page),
  });
  if (tag && search === tag) params.set('tag', tag);
  else if (search.trim()) params.set('query', search.trim().slice(0, 100));
  if (role === 'visitor' || role === 'follower') params.set('preview_as', role);
  else if (role) {
    params.set('preview_as', 'tier');
    params.set('tier_id', role);
  }
  if (cursor) params.set('cursor', cursor);
  const path = '/creators/' + original.creator.handle + '/posts?' + params;
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(
      () =>
        api<ArchiveResults>('GET', path).then(
          (data) => {
            if (active) {
              show({ ...data, path });
              fail(false);
            }
          },
          () => {
            if (active) {
              fail(true);
              show(undefined);
            }
          },
        ),
      search ? 180 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [path, search]);
  const page = result?.path === path ? result : undefined;
  const popular = (result?.popular ?? []).flatMap((p) => {
    const d = targets.find((d) => d.key === 'post:' + p.id);
    return d ? [{ ...d, path: resolve(d) }] : [];
  });
  return (
    <PostArchive
      base=""
      title={title}
      selection={selection}
      facets={result?.facets}
      tiers={original.tiers.map(({ id, name }) => ({ id, name }))}
      change={({ suche: _search, ...next }) => {
        go('');
        set(next);
      }}
      discussion={site.article?.forum !== false}
      gift={<GiftSpotlight page={original} site={site} preview />}
      popular={popular}
      navigate={navigate}
      searchValue={search}
      onSearch={(v) => {
        go('');
        onSearch(v);
      }}
    >
      {failed && <p role="alert">Die Filter konnten nicht geladen werden.</p>}
      {children(page?.items.map((p) => 'post:' + p.id))}
      {cursor && (
        <button className="btn small" onClick={() => go('')}>
          Zur ersten Seite
        </button>
      )}
      {page?.next_cursor && (
        <button className="btn small" onClick={() => go(page.next_cursor!)}>
          Weitere Beiträge
        </button>
      )}
    </PostArchive>
  );
}
