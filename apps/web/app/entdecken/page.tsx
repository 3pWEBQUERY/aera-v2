import type { Metadata } from 'next';
import { creatorUrl, sponsoringUrl } from '@aera/core/page';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { Discover } from '@/components/discover';
import { FanHero } from '@/components/fan-hero';
import { Icon } from '@/components/icons';
import { StructuredData } from '@/components/structured-data';
import { FanShell } from '@/components/fan-shell';
import { TILE_NAMES, TILES } from '@/components/onboarding/form';
import { webOrigin } from '@/lib/config';
import { platformMetadata } from '@/lib/platform-seo';
import { confirmPath, JOIN_PATH, type SearchParams } from '@/lib/paths';
import { getMessages, getUser, serverApi } from '@/lib/server';
import type { Discovery } from '@/lib/types';

const PATH = '/entdecken';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [{ member }, search] = await Promise.all([getMessages(), searchParams]);
  const cursor =
    typeof search.cursor === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(search.cursor) ? search.cursor : '';
  const filtered = Boolean(search.suche || search.thema);
  const path = cursor && !filtered ? PATH + '?cursor=' + cursor : PATH;
  return {
    ...(await platformMetadata(path, member.discover + ' · Ovateo', member.discoverText)),
    ...(filtered && { robots: { index: false, follow: true } }),
  };
}

/** Creator entdecken (F-11), auch ohne Konto. Thema und Suche stehen in der Adresse. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const query = typeof search.suche === 'string' ? search.suche.trim().slice(0, 100) : '';
  const topic = TILE_NAMES.find((name) => name === search.thema) ?? null;
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined;
  const href = (chosen: { thema?: string; cursor?: string }) => {
    const all = Object.entries({ suche: query, ...chosen }).filter(
      (entry): entry is [string, string] => !!entry[1],
    );
    return all.length ? `${PATH}?${new URLSearchParams(all)}` : PATH;
  };
  const [t, user, found] = await Promise.all([
    getMessages(),
    getUser(),
    serverApi<Discovery>(
      `/creators?${new URLSearchParams({
        limit: '24',
        ...(query && { query }),
        ...(topic && { types: TILES[topic].join(',') }),
        ...(cursor && { cursor }),
      })}`,
    ),
  ]);
  if (user?.mfa_required) redirect(confirmPath(href({ thema: topic ?? undefined, cursor })));
  const { member } = t;
  const searchForm = (
    <form role="search" className="search wide" action="/entdecken">
      {topic && <input type="hidden" name="thema" value={topic} />}
      <input
        type="search"
        name="suche"
        aria-label={member.search}
        placeholder={member.search}
        maxLength={100}
        defaultValue={query}
        key={query}
      />
      <button className="icon-btn" aria-label={t.studio.searchAction}>
        <Icon name="search" size={18} />
      </button>
    </form>
  );
  const sponsors = (
    <div className="heading-actions">
      <a className="btn" href={sponsoringUrl(webOrigin())}>
        Sponsoring ↗
      </a>
    </div>
  );
  const content = (
    <Discover
      t={t}
      creators={found?.items ?? []}
      types={found?.types ?? []}
      topic={topic}
      query={query || undefined}
      links={{
        topic: (value) => href({ thema: value }),
        more: found?.next_cursor ? href({ thema: topic ?? undefined, cursor: found.next_cursor }) : null,
        first: cursor ? href({ thema: topic ?? undefined }) : null,
      }}
      page={(handle) => creatorUrl(webOrigin(), handle)}
    />
  );
  if (user) {
    return (
      <FanShell
        view="discover"
        user={user}
        title={member.discover}
        intro={member.discoverText}
        actions={searchForm}
      >
        {sponsors}
        {content}
      </FanShell>
    );
  }
  return (
    <>
      {!query && !topic && !!found?.items.length && (
        <StructuredData
          data={{
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: member.discover,
            mainEntity: {
              '@type': 'ItemList',
              itemListElement: found.items.map((person, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: person.name,
                url: person.url ?? creatorUrl(webOrigin(), person.handle),
              })),
            },
          }}
        />
      )}
      <header className="mast">
        <Brand />
        <div className="mast-tools">
          <Link className="btn" href={`/anmelden?weiter=${encodeURIComponent(PATH)}`}>
            {t.site.signIn}
          </Link>
          <Link className="btn primary" href={JOIN_PATH}>
            {t.join.register}
          </Link>
        </div>
      </header>
      <main id="inhalt" className="discover" data-fan="discover">
        <FanHero view="discover" title={member.discover} intro={member.discoverText}>
          {searchForm}
        </FanHero>
        {sponsors}
        {content}
      </main>
    </>
  );
}
