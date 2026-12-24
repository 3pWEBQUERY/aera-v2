import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FanShell } from '@/components/fan-shell';
import { Icon } from '@/components/icons';
import { Library } from '@/components/library';
import { webOrigin } from '@/lib/config';
import type { SearchParams } from '@/lib/paths';
import { getLocale, getMessages, requireUser, serverApi } from '@/lib/server';
import type { LibraryCreator, LibraryItem, Page as ApiPage, PodcastFeed } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.library };
}

/** Bibliothek (F-4). Creator, Art und Suche stehen in der Adresse. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const text = (key: string) => {
    const value = search[key];
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : undefined;
  };
  const chosen = { creator: text('creator'), art: text('art'), suche: text('suche') };
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined;
  const href = (change: Partial<typeof chosen> & { cursor?: string }) => {
    const all = Object.entries({ ...chosen, ...change }).filter(
      (entry): entry is [string, string] => !!entry[1],
    );
    return all.length ? `/bibliothek?${new URLSearchParams(all)}` : '/bibliothek';
  };
  const user = await requireUser(href({ cursor }));
  const kind = chosen.art === 'beitraege' ? 'post' : chosen.art === 'produkte' ? 'product' : null;
  const creators = (await serverApi<{ items: LibraryCreator[] }>('/library/creators'))?.items ?? [];
  const creator = chosen.creator ? (creators.find((c) => c.handle === chosen.creator) ?? notFound()) : null;
  const filtered = Boolean(creator || kind || chosen.suche || cursor);
  const load = (query: Record<string, string>) =>
    serverApi<ApiPage<LibraryItem>>(`/library?${new URLSearchParams(query)}`);
  const [t, locale, items, started, products, podcasts] = await Promise.all([
    getMessages(),
    getLocale(),
    load({
      limit: '24',
      ...(creator && { creator_id: creator.id }),
      ...(kind && { kind }),
      ...(chosen.suche && { query: chosen.suche }),
      ...(cursor && { cursor }),
    }),
    filtered ? null : load({ state: 'in_progress', limit: '3' }),
    // Die Auswahl nach Art hilft erst, wenn es beide gibt.
    kind ? null : load({ kind: 'product', limit: '1', ...(creator && { creator_id: creator.id }) }),
    serverApi<{ items: PodcastFeed[] }>('/library/podcasts'),
  ]);
  return (
    <FanShell
      view="library"
      user={user}
      actions={
        <>
          {podcasts?.items.length ? (
            <Link className="btn small" href="/bibliothek/podcasts">
              <Icon name="music" size={18} />
              {t.podcasts.title}
            </Link>
          ) : null}
          <Link className="btn small" href="/leseliste">
            <Icon name="bookmark" size={18} />
            {t.reading.title}
          </Link>
        </>
      }
    >
      <Library
        t={t}
        locale={locale}
        creators={creators}
        creator={creator}
        items={items?.items ?? []}
        started={started?.items ?? []}
        kind={kind}
        kinds={kind !== null || Boolean(products?.items.length)}
        query={chosen.suche}
        links={{
          creator: (handle) => href({ creator: handle }),
          kind: (value) => href({ art: value }),
          older: items?.next_cursor ? href({ cursor: items.next_cursor }) : null,
          newest: cursor ? href({}) : null,
          page: (handle) => creatorUrl(webOrigin(), handle),
        }}
      />
    </FanShell>
  );
}
