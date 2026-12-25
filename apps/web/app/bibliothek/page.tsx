import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FanShell } from '@/components/fan-shell';
import { Icon } from '@/components/icons';
import { KIND_PATHS, Library } from '@/components/library';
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
  const kinds = Object.keys(KIND_PATHS) as LibraryItem['kind'][];
  const kind = kinds.find((key) => KIND_PATHS[key] === chosen.art) ?? null;
  const creators = (await serverApi<{ items: LibraryCreator[] }>('/library/creators'))?.items ?? [];
  const creator = chosen.creator ? (creators.find((c) => c.handle === chosen.creator) ?? notFound()) : null;
  const filtered = Boolean(creator || kind || chosen.suche || cursor);
  const load = (query: Record<string, string>) =>
    serverApi<ApiPage<LibraryItem>>(`/library?${new URLSearchParams(query)}`);
  const [t, locale, items, started, podcasts, ...found] = await Promise.all([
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
    serverApi<{ items: PodcastFeed[] }>('/library/podcasts'),
    // Zur Auswahl steht nur, was es gibt.
    ...kinds.map((key) => load({ kind: key, limit: '1', ...(creator && { creator_id: creator.id }) })),
  ]);
  return (
    <FanShell
      view="library"
      intro={t.fanIntro.library}
      user={user}
      actions={
        <>
          <Link className="btn small" href="/bestellungen">
            <Icon name="shop" size={18} />
            {t.studio.orders}
          </Link>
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
        kinds={kinds.filter((key, i) => key === kind || found[i]?.items.length)}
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
