import type { Metadata } from 'next';
import { Site, SiteList } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import type { SearchParams } from '@/lib/paths';
import { siteData, siteMetadata } from '@/lib/seo';
import { getLocale, getMessages } from '@/lib/server';
import { filterQuery, loadCollections, loadPosts, loadSite, readFilter, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const site = await loadSite((await params).handle);
  const { home } = siteLinks(site.creator.handle);
  const search = await searchParams;
  return {
    ...siteMetadata(site, home, home),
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
      <Visit handle={handle} />
      {filter ? (
        <SiteList {...shared} filter={filter} collection={collection} />
      ) : (
        <>
          <StructuredData data={siteData(page, shared.links.home)} />
          <Site {...shared} collections={collections} />
        </>
      )}
    </main>
  );
}
