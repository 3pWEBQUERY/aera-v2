import 'server-only';
import { websiteTheme } from './color';
import { domainUrl } from '@aera/core/domain';
import { creatorUrl, TAG_MAX } from '@aera/core/page';
import type { PostDisplay } from '@aera/core/post-display';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { PostResults } from './post-archive';
import type { SiteLinks } from '@/components/site';
import { headers } from 'next/headers';
import { OWN_DOMAIN_HEADER, webOrigin } from './config';
import { getLocale, getMessages, serverApi } from './server';
import { siteSections } from './site-sections';
import { menuTabs, savedMenu } from './page-menu';
import { MEMBER_HOME, type SearchParams } from './paths';
import type {
  CampaignView,
  Collection,
  CommentPage,
  Page,
  BundleView,
  PublicCourse,
  ProductView,
  PublicLinkPage,
  PublicPage,
} from './types';

export const load = async <T>(path: string) => (await serverApi<T>(path)) ?? notFound();

/** Je Anfrage einmal, auch wenn Titel und Inhalt dieselbe Seite brauchen. */
export const loadSite = cache(async (handle: string) => {
  const page = await load<PublicPage>(`/creators/${encodeURIComponent(handle)}?locale=${await getLocale()}`);
  return websiteTheme(page);
});
/** Für öffentlich cachebare Bilder und Suchmaschinen gilt immer die Sicht ohne Anmeldung. */
export const publicSite = async (handle: string) =>
  (await serverApi<PublicPage>(`/creators/${encodeURIComponent(handle)}`, 'notFound', 'public')) ??
  notFound();
export const loadLinkPage = cache(async (handle: string, slug = '') =>
  load<PublicLinkPage>(
    `/creators/${encodeURIComponent(handle)}?page=links&slug=${encodeURIComponent(slug)}&locale=${await getLocale()}`,
  ),
);
export const loadPosts = cache((handle: string, query: string) =>
  load<PostResults>(`/creators/${encodeURIComponent(handle)}/posts?${query}`),
);

export const loadProduct = cache(async (handle: string, slug: string) =>
  load<ProductView>(
    `/creators/${encodeURIComponent(handle)}/products/${encodeURIComponent(slug)}?locale=${await getLocale()}`,
  ),
);

export const loadBundle = cache(async (handle: string, slug: string) =>
  load<BundleView>(
    `/creators/${encodeURIComponent(handle)}/bundles/${encodeURIComponent(slug)}?locale=${await getLocale()}`,
  ),
);

export const loadCourse = cache(async (handle: string, slug: string) =>
  load<PublicCourse>(
    `/creators/${encodeURIComponent(handle)}/courses/${encodeURIComponent(slug)}?locale=${await getLocale()}`,
  ),
);

export const loadCampaign = cache((handle: string, slug: string) =>
  load<CampaignView>(`/creators/${encodeURIComponent(handle)}/campaigns/${encodeURIComponent(slug)}`),
);

const firstCollections = cache((handle: string) =>
  load<Page<Collection>>(`/creators/${encodeURIComponent(handle)}/collections?limit=100`),
);

/** Ein geteilter Link bleibt gültig, auch wenn die Sammlung aus der ersten Seite gerutscht ist. */
export const loadCollectionBySlug = cache(async (handle: string, slug: string) => {
  const query = new URLSearchParams({ slug, limit: '1' });
  const page = await load<Page<Collection>>(`/creators/${encodeURIComponent(handle)}/collections?${query}`);
  return page.items.find((item) => item.slug === slug);
});

export const loadCollections = cache(async (handle: string, slug?: string) => {
  const page = await firstCollections(handle);
  if (!slug || page.items.some((item) => item.slug === slug)) return page;
  const selected = await loadCollectionBySlug(handle, slug);
  return selected ? { ...page, items: [...page.items, selected] } : page;
});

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

/** Reihenfolge und Anzahl, wie sie der Creator eingestellt hat. Treffer einer Suche stehen immer von neu nach alt. */
export const postOrder = ({ sort, per_page }: PostDisplay, filter: SiteFilter) => ({
  sort: filter && 'suche' in filter ? 'newest' : sort,
  limit: String(per_page),
});

/** Die API zählt nur für diesen Besucher sichtbare Beiträge. */
async function hasHomePosts(page: PublicPage) {
  if (!page.page.sections.some(({ kind }) => kind === 'posts')) return false;
  const { handle } = page.creator;
  const order = postOrder(page.theme.post_display, null);
  const first = await loadPosts(handle, new URLSearchParams({ ...order, limit: '1' }).toString());
  return first.items.length > 0;
}

/** Auf Unterseiten führen die Reiter zu den sichtbaren Abschnitten der ungefilterten Startseite. */
export const detailLinks = cache(
  async (handle: string, older: string | null = null, filter: SiteFilter = null): Promise<SiteLinks> => {
    const page = await loadSite(handle);
    const links = await siteLinks(handle, older, filter, page);
    if (page.website) return links;
    const menu = savedMenu(page.page.sections);
    if (!menu && page.theme.layout !== 'banner') return links;
    const t = await getMessages();
    const sections = menuTabs(
      menu,
      siteSections(page, await hasHomePosts(page), t),
      t.area.tabStart,
      page.theme.layout === 'banner',
    );
    return { ...links, sections };
  },
);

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

/**
 * Adresse der Kasse, wenn die Seite unter einer eigenen Domain offen ist. Dort gilt das Sitzungs-Cookie nicht, wer
 * kauft, hätte danach keinen Zugang. Unter name.<Domain> steht die Kasse auf der Seite selbst.
 */
export const checkoutSite = async (handle: string) =>
  (await headers()).get(OWN_DOMAIN_HEADER) ? creatorUrl(webOrigin(), handle) : undefined;

/** Meldeformular zu einer Seite, einem Beitrag oder etwas darauf (A-3). Es liegt auf der Hauptdomain. */
export const reportUrl = (address: string, part?: { kommentar: string }) =>
  `${webOrigin()}/melden?${new URLSearchParams({ adresse: address, ...part })}`;

/** Links bleiben auf der Adresse, unter der die Seite gerade offen ist: eigene Domain oder name.<Domain>. */
export async function siteLinks(
  handle: string,
  older: string | null = null,
  filter: SiteFilter = null,
  page?: PublicPage,
): Promise<SiteLinks> {
  const request = await headers();
  const own = request.get(OWN_DOMAIN_HEADER);
  // Nach Anmeldung oder Zahlung auf /c/... bleibt die Sitzung auf der Hauptdomain.
  // Unter einer eigenen Adresse bleiben alle öffentlichen Links beim selben Host.
  const onPlatform =
    request.get('host') === new URL(webOrigin()).host &&
    page?.website?.site.pages.some((p) => p.blocks.some((b) => b.visible && b.social));
  const home = own
    ? domainUrl(webOrigin(), own)
    : onPlatform
      ? webOrigin() + '/c/' + handle
      : creatorUrl(webOrigin(), handle);
  return {
    home,
    links: `${home}/links`,
    forum: `${home}/forum`,
    chat: `${home}/chat`,
    post: (slug) => `${home}/beitrag/${slug}`,
    product: (slug) => `${home}/produkt/${slug}`,
    bundle: (slug) => `${home}/bundle/${slug}`,
    course: (slug) => `${home}/kurs/${slug}`,
    learn: (id) => `${webOrigin()}/bibliothek/kurs/${id}`,
    delivery: (id) => `${webOrigin()}/bibliothek/produkt/${id}`,
    list: (chosen) => `${home}?${new URLSearchParams(chosen)}`,
    follow: `${webOrigin()}/folgen/${handle}`,
    message: `${webOrigin()}/nachricht/${handle}`,
    call: (id) => `${webOrigin()}/calls/neu/${handle}/${id}`,
    group: (id) => `${webOrigin()}/calls/gruppe/${id}`,
    request: (id) => `${webOrigin()}/anfragen/neu/${handle}/${id}`,
    members: webOrigin() + MEMBER_HOME,
    enter: (path = '') => `${webOrigin()}/anmelden?weiter=${encodeURIComponent(`/c/${handle}${path}`)}`,
    report: (path = '') => reportUrl(home + path),
    signIn: (slug) => `${webOrigin()}/anmelden?weiter=${encodeURIComponent(`/c/${handle}/beitrag/${slug}`)}`,
    platform: webOrigin(),
    older: older && `${home}?${new URLSearchParams({ ...filter, cursor: older })}`,
  };
}
