import { FROM_PARAM, PLATFORMS } from '@aera/core/channels';
import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { Site, SiteList } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import type { SearchParams } from '@/lib/paths';
import { stripeKey, webOrigin } from '@/lib/config';
import { siteData, siteMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import {
  checkoutSite,
  filterQuery,
  loadCollections,
  loadPosts,
  loadSite,
  postOrder,
  readFilter,
  siteLinks,
} from '@/lib/site';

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
  const [t, locale, posts, user] = await Promise.all([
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
  ]);
  // Wer aus dem Chat einer Plattform kommt, sieht keinen Stream einer anderen; Twitch untersagt solche Verweise.
  const from = PLATFORMS.find((platform) => platform === search[FROM_PARAM]);
  const only = <T extends { platform: string }>(list: T[]) =>
    from ? list.filter(({ platform }) => platform === from) : list;
  const shared = {
    page: { ...page, channels: only(page.channels), live: only(page.live) },
    posts: posts.items,
    t,
    locale,
    signedIn: user !== null,
    links: await siteLinks(handle, posts.next_cursor, filter),
  };
  return (
    <main id="inhalt">
      <Visit handle={handle} />
      {!filter && <StructuredData data={siteData(page, page.url)} />}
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
          <Site {...shared} collections={collections} />
        )}
      </CheckoutProvider>
    </main>
  );
}
