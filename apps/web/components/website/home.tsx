import { notFound, redirect } from 'next/navigation';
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
  load,
  loadCollections,
  loadPosts,
  loadSite,
  postOrder,
  readFilter,
  siteLinks,
  detailLinks,
} from '@/lib/site';
import { archiveHref, archiveRequest, archiveSelection, type ArchiveResults } from '@/lib/post-archive';
import type { ReadingItem } from '@/lib/types';

interface Props {
  params: Promise<{ handle: string; slug?: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const site = await loadSite(handle);
  const name =
    slug &&
    (site.website?.site.pages.find((p) => p.slug === slug)?.name ??
      site.website?.targets.find((t) => t.path === '/' + slug)?.title);
  const search = await searchParams;
  const metadata = siteMetadata(site, site.url, site.url + (slug ? '/' + slug : ''));
  const title = name && name + ' · ' + site.creator.name;
  return {
    ...metadata,
    ...(title && { title: { absolute: title }, openGraph: { ...metadata.openGraph, title } }),
    // Listen und ältere Seiten führen zu den Beiträgen, sollen aber selbst nicht in Suchergebnissen stehen.
    ...((readFilter(search) || search.cursor || (slug === 'beitraege' && Object.keys(search).length)) && {
      robots: { index: false, follow: true },
    }),
  };
}

/** Öffentliche Seite eines Creators, erreichbar unter name.<domain> (siehe proxy.ts). */
export default async function Page({ params, searchParams }: Props) {
  const { handle, slug } = await params;
  const search = await searchParams;
  const selected = readFilter(search);
  const isArchive = slug === 'beitraege' && (!selected || 'suche' in selected);
  const filter = isArchive ? null : selected;
  const { cursor } = search;
  const page = await loadSite(handle);
  const design = page.website;
  const custom = design?.site.pages.find((p) => p.slug === (slug ?? ''));
  const social = !filter && !cursor && custom?.blocks.find((b) => b.visible && b.social)?.social;
  const collections = social
    ? []
    : (await loadCollections(handle, filter && 'sammlung' in filter ? filter.sammlung : undefined)).items;
  const { query, collection } = filterQuery(filter, collections);
  const hub = slug && design?.targets.find((d) => d.key.startsWith('hub:') && d.path === '/' + slug);
  if (slug && !custom && !hub) {
    const moved = design?.site.pages.find((p) => p.id === design.aliases[slug]);
    if (moved) {
      const next = new URL(page.url + '/' + moved.slug);
      for (const [key, values] of Object.entries(search)) {
        if (values === undefined) continue;
        for (const value of [values].flat()) next.searchParams.append(key, value);
      }
      redirect(next.href);
    }
    if (!design) redirect(webOrigin() + '/' + encodeURIComponent(slug));
    notFound();
  }
  const selection = isArchive ? archiveSelection(search, page.theme.post_display.sort) : null;
  const postParams = new URLSearchParams({
    ...(social ? { sort: 'newest', limit: '12' } : postOrder(page.theme.post_display, filter)),
    ...query,
    ...(selection && archiveRequest(selection)),
    ...(typeof cursor === 'string' && { cursor }),
  });
  const [t, locale, posts, user, football, episodes] = await Promise.all([
    getMessages(),
    getLocale(),
    selection
      ? load<ArchiveResults>(`/creators/${encodeURIComponent(handle)}/posts?${postParams}`)
      : loadPosts(handle, postParams.toString()),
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
    (page.theme.post_display.view === 'feed' || (social && social.tabs.some((tab) => tab.key === 'feed'))) &&
    user &&
    !user.mfa_required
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
      : await siteLinks(handle, posts.next_cursor, null, page),
  };
  if (design && shared.links.older && !filter) {
    const older = new URL(shared.links.older);
    // Bei lokalen IP-Adressen gehört /c/<handle> zur Adresse der Creator-Seite.
    older.pathname = older.pathname.replace(/\/$/, '') + '/beitraege';
    shared.links.older =
      selection && posts.next_cursor
        ? archiveHref(shared.links.home + '/beitraege', selection, posts.next_cursor)
        : older.href;
  }
  return (
    <>
      <Visit handle={handle} guest={!user} page={social ? 'social' : undefined} />
      {!slug && !filter && !cursor && <StructuredData data={siteData(shared.page, page.url)} />}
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
          <Site
            {...shared}
            archive={selection && 'facets' in posts ? { selection, results: posts } : undefined}
            social={
              social
                ? {
                    active: social.tabs.find((tab) => tab.key === search.ansicht)?.key,
                    cursor: posts.next_cursor,
                    owner: user?.creator_id === page.creator.id && !user.team && !user.mfa_required,
                  }
                : undefined
            }
            websiteSlug={slug ?? (cursor && design ? 'beitraege' : '')}
            collections={collections}
            football={football?.items}
            episodes={episodes?.items}
          />
        )}
      </CheckoutProvider>
    </>
  );
}
