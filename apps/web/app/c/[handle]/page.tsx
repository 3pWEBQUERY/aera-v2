import { FROM_PARAM, PLATFORMS } from '@aera/core/channels';
import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { Site, SiteList } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import type { SearchParams } from '@/lib/paths';
import { stripeKey, webOrigin } from '@/lib/config';
import { siteData, siteMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser, serverApi } from '@/lib/server';
import {
  checkoutSite,
  filterQuery,
  loadCollections,
  loadPosts,
  loadSite,
  postOrder,
  readFilter,
  siteLinks,
  detailLinks,
} from '@/lib/site';
import type { ReadingItem } from '@/lib/types';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const site = await loadSite((await params).handle);
  const search = await searchParams;
  return {
    ...siteMetadata(site, site.url, site.url),
    // Listen und ältere Seiten führen zu den Beiträgen, sollen aber selbst nicht in Suchergebnissen stehen.
    ...((readFilter(search) || search.cursor) && { robots: { index: false, follow: true } }),
  };
}

/** Öffentliche Seite eines Creators, erreichbar unter name.<domain> (siehe proxy.ts). */
export default async function Page({ params, searchParams }: Props) {
  const { handle } = await params;
  const search = await searchParams;
  const filter = readFilter(search);
  const { items: collections } = await loadCollections(handle);
  const { query, collection } = filterQuery(filter, collections);
  const { cursor } = search;
  const page = await loadSite(handle);
  const [t, locale, posts, user, football, episodes] = await Promise.all([
    getMessages(),
    getLocale(),
    loadPosts(
      handle,
      new URLSearchParams({
        ...postOrder(page.theme.post_display, filter),
        ...query,
        ...(typeof cursor === 'string' && { cursor }),
      }).toString(),
    ),
    getUser(),
    serverApi<{ items: import('@aera/core/fm').Book[] }>(
      '/fm/index?handle=' + encodeURIComponent(handle),
      'null',
    ),
    !filter
      ? serverApi<{ items: import('@aera/core/episodes').Summary[] }>(
          '/episodes/index?handle=' + encodeURIComponent(handle),
          'null',
        )
      : null,
  ]);
  // Im Feed merkt man sich Beiträge gleich dort.
  const reading =
    page.theme.post_display.view === 'feed' && user && !user.mfa_required
      ? await serverApi<{ items: ReadingItem[] }>('/library/reading-list')
      : null;
  // Wer aus dem Chat einer Plattform kommt, sieht keinen Stream einer anderen; Twitch untersagt solche Verweise.
  const from = PLATFORMS.find((platform) => platform === search[FROM_PARAM]);
  const only = <T extends { platform: string }>(list: T[]) =>
    from ? list.filter(({ platform }) => platform === from) : list;
  const shared = {
    page: { ...page, channels: only(page.channels), live: only(page.live) },
    posts: posts.items,
    saved: reading?.items.map(({ id }) => id),
    t,
    locale,
    signedIn: user !== null,
    links: filter
      ? await detailLinks(handle, posts.next_cursor, filter)
      : await siteLinks(handle, posts.next_cursor),
  };
  return (
    <>
      <Visit handle={handle} />
      {!filter && !cursor && <StructuredData data={siteData(shared.page, page.url)} />}
      <CheckoutProvider
        creator={{ id: page.creator.id, handle: page.creator.handle, name: page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        color={page.theme.accent_color}
        elsewhere={await checkoutSite(handle)}
      >
        {filter ? (
          <SiteList {...shared} filter={filter} collection={collection} />
        ) : (
          <Site {...shared} collections={collections} football={football?.items} episodes={episodes?.items} />
        )}
      </CheckoutProvider>
    </>
  );
}
