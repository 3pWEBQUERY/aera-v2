import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { Site, SiteList } from '@/components/site';
import { imagePath } from '@/lib/images';
import type { SearchParams } from '@/lib/paths';
import { stripeKey, webOrigin } from '@/lib/config';
import { getLocale, getMessages } from '@/lib/server';
import { filterQuery, loadCollections, loadPosts, loadSite, readFilter, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { creator, page } = await loadSite((await params).handle);
  const { home } = siteLinks(creator.handle);
  const description = page.seo_description ?? creator.bio ?? undefined;
  return {
    title: { absolute: page.seo_title ?? creator.name },
    description,
    alternates: { canonical: home },
    openGraph: {
      title: creator.name,
      description,
      url: home,
      images: creator.cover ? [new URL(imagePath(creator.cover), home).href] : [],
    },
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
  const [t, locale, page, posts] = await Promise.all([
    getMessages(),
    getLocale(),
    loadSite(handle),
    loadPosts(
      handle,
      new URLSearchParams({ ...query, ...(typeof cursor === 'string' && { cursor }) }).toString(),
    ),
  ]);
  const shared = {
    page,
    posts: posts.items,
    t,
    locale,
    links: siteLinks(handle, posts.next_cursor, filter),
  };
  return (
    <main id="inhalt">
      <CheckoutProvider
        creator={{ id: page.creator.id, handle: page.creator.handle, name: page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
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
