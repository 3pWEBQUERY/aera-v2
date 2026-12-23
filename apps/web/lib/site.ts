import 'server-only';
import { creatorUrl, TAG_MAX } from '@aera/core/page';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { SiteLinks } from '@/components/site';
import { webOrigin } from './config';
import { serverApi } from './server';
import { MEMBER_HOME, type SearchParams } from './paths';
import type { Collection, CommentPage, LinkPage, Page, PostView, ProductView, PublicPage } from './types';

const load = async <T>(path: string) => (await serverApi<T>(path)) ?? notFound();

/** Je Anfrage einmal, auch wenn Titel und Inhalt dieselbe Seite brauchen. */
export const loadSite = cache((handle: string) =>
  load<PublicPage>(`/creators/${encodeURIComponent(handle)}`),
);
export const loadLinkPage = cache((handle: string) =>
  load<Omit<PublicPage, 'page'> & { page: LinkPage }>(`/creators/${encodeURIComponent(handle)}?page=links`),
);
export const loadPosts = cache((handle: string, query: string) =>
  load<Page<PostView>>(`/creators/${encodeURIComponent(handle)}/posts?${query}`),
);

export const loadProduct = cache((handle: string, slug: string) =>
  load<ProductView>(`/creators/${encodeURIComponent(handle)}/products/${encodeURIComponent(slug)}`),
);

export const loadCollections = cache((handle: string) =>
  load<Page<Collection>>(`/creators/${encodeURIComponent(handle)}/collections?limit=100`),
);

export const loadComments = (postId: string) => load<CommentPage>(`/posts/${postId}/comments`);

/** Auswahl auf der Seite: höchstens eine auf einmal. */
export type SiteFilter = { suche: string } | { schlagwort: string } | { sammlung: string } | null;
export function readFilter(params: Awaited<SearchParams>): SiteFilter {
  const text = (key: string) => {
    const value = params[key];
    return typeof value === 'string' ? value.trim().slice(0, 100) : '';
  };
  if (text('suche')) return { suche: text('suche') };
  if (text('schlagwort')) return { schlagwort: text('schlagwort').slice(0, TAG_MAX) };
  if (text('sammlung')) return { sammlung: text('sammlung') };
  return null;
}

/** Abfrage an die API, dazu die Sammlung, falls eine gewählt ist. */
export function filterQuery(
  filter: SiteFilter,
  collections: Collection[],
): { query: Record<string, string>; collection?: Collection } {
  if (!filter) return { query: {} };
  if ('suche' in filter) return { query: { query: filter.suche } };
  if ('schlagwort' in filter) return { query: { tag: filter.schlagwort } };
  const collection = collections.find((item) => item.slug === filter.sammlung) ?? notFound();
  return { query: { collection: collection.id }, collection };
}

/** Meldeformular zu einer Seite, einem Beitrag oder etwas darauf (A-3). Es liegt auf der Hauptdomain. */
export const reportUrl = (address: string, part?: { kommentar: string }) =>
  `${webOrigin()}/melden?${new URLSearchParams({ adresse: address, ...part })}`;

export function siteLinks(handle: string, older: string | null = null, filter: SiteFilter = null): SiteLinks {
  const home = creatorUrl(webOrigin(), handle);
  return {
    home,
    links: `${home}/links`,
    post: (slug) => `${home}/beitrag/${slug}`,
    product: (slug) => `${home}/produkt/${slug}`,
    delivery: (id) => `${webOrigin()}/bibliothek/produkt/${id}`,
    list: (chosen) => `${home}?${new URLSearchParams(chosen)}`,
    follow: `${webOrigin()}/folgen/${handle}`,
    message: `${webOrigin()}/nachricht/${handle}`,
    members: webOrigin() + MEMBER_HOME,
    enter: (path = '') => `${webOrigin()}/anmelden?weiter=${encodeURIComponent(`/c/${handle}${path}`)}`,
    report: (path = '') => reportUrl(home + path),
    signIn: (slug) => `${webOrigin()}/anmelden?weiter=${encodeURIComponent(`/c/${handle}/beitrag/${slug}`)}`,
    platform: webOrigin(),
    older: older && `${home}?${new URLSearchParams({ ...filter, cursor: older })}`,
  };
}
