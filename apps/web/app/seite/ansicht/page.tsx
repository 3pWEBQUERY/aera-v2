import { archiveRequest, archiveSelection, type ArchiveResults, type PostResults } from '@/lib/post-archive';
import { websiteTheme } from '@/lib/color';
import { isLocale } from '@aera/core/translation';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { FanView } from '@/components/area/fan-view';
import {
  Site,
  SiteBundle,
  SiteCourse,
  SiteList,
  SitePost,
  SiteProduct,
  type SiteLinks,
} from '@/components/site';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import { filterQuery, postOrder, readFilter } from '@/lib/site';
import type {
  BundleView,
  Collection,
  CommentPage,
  Page as ApiPage,
  ProductView,
  PublicCourse,
  PublicPage,
} from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.asFan };
}

/** Als Fan ansehen. Rolle, Breite und Beitrag stehen in der Adresse. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const { als, breite, beitrag, produkt, bundle: paket, kurs, cursor, sprache } = search;
  const slug = typeof search.seite === 'string' ? search.seite : '';
  const selected = readFilter(search);
  const archive = slug === 'beitraege' && !beitrag && (!selected || 'suche' in selected);
  const chosen = archive ? null : selected;
  const data = await loadArea('/seite/ansicht');
  const tier = data.tiers.find((x) => x.id === als && x.status === 'published');
  const role = tier?.id ?? (als === 'follower' ? 'follower' : 'visitor');
  const phone = breite === 'handy';
  const language = isLocale(sprache) ? sprache : undefined;
  const query = tier ? `preview_as=tier&tier_id=${tier.id}` : `preview_as=${role}`;
  const translated = language ? `${query}&locale=${language}` : query;
  const path = `/creators/${data.creator.handle}`;
  const collections =
    (await serverApi<ApiPage<Collection>>(`${path}/collections?limit=100&${query}`))?.items ?? [];
  const { query: filterParams, collection } = filterQuery(chosen, collections);
  const selection = archive ? archiveSelection(search, data.theme.post_display.sort) : null;
  const filter = new URLSearchParams(
    typeof beitrag === 'string'
      ? { slug: beitrag, recommendations: '1' }
      : {
          ...postOrder(data.theme.post_display, chosen),
          ...filterParams,
          ...(selection && archiveRequest(selection)),
          ...(typeof cursor === 'string' && { cursor }),
        },
  );
  const [t, locale, page, posts, product, bundle, course, football] = await Promise.all([
    getMessages(),
    getLocale(),
    serverApi<PublicPage>(`${path}?${translated}`),
    selection
      ? serverApi<ArchiveResults>(`${path}/posts?${query}&${filter}`)
      : serverApi<PostResults>(`${path}/posts?${query}&${filter}`),
    typeof produkt === 'string'
      ? serverApi<ProductView>(`${path}/products/${encodeURIComponent(produkt)}?${translated}`)
      : null,
    typeof paket === 'string'
      ? serverApi<BundleView>(`${path}/bundles/${encodeURIComponent(paket)}?${translated}`)
      : null,
    typeof kurs === 'string'
      ? serverApi<PublicCourse>(`${path}/courses/${encodeURIComponent(kurs)}?${translated}`)
      : null,
    serverApi<{ items: import('@aera/core/fm').Book[] }>(
      '/fm/index?handle=' + encodeURIComponent(data.creator.handle),
      'null',
    ),
  ]);
  if (!page || !posts) notFound();

  const href = (change: Record<string, string | undefined>) => {
    const values = { als: role, breite: phone ? 'handy' : undefined, sprache: language, ...change };
    const params = new URLSearchParams(
      Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1])),
    );
    return `/seite/ansicht?${params}`;
  };
  const links: SiteLinks = {
    website: (d) => {
      const url = new URL(d.path, page.url);
      const route = url.pathname.slice(1);
      if (
        d.key.startsWith('tier:') ||
        d.key.startsWith('page:') ||
        d.key.startsWith('anchor:') ||
        ['hub:club', 'hub:shop', 'hub:posts', 'hub:courses'].includes(d.key)
      )
        return href({ seite: route }) + url.hash;
      if (d.key.startsWith('collection:'))
        return href({ sammlung: url.searchParams.get('sammlung') ?? undefined });
      const [key, value] = route.split('/');
      if (key && ['beitrag', 'produkt', 'kurs'].includes(key)) return href({ [key]: value });
      if (d.key === 'hub:message') return href({});
      return url.href;
    },
    home: href({}),
    post: (slug) => href({ beitrag: slug }),
    product: (slug) => href({ produkt: slug }),
    bundle: (slug) => href({ bundle: slug }),
    course: (slug) => href({ kurs: slug }),
    learn: () => href({}),
    delivery: () => href({}),
    list: (selected) => href(selected),
    keep: { als: role, ...(phone && { breite: 'handy' }), ...(language && { sprache: language }) },
    follow: null,
    message: null,
    request: null,
    call: null,
    group: null,
    signIn: () => null,
    older:
      posts.next_cursor &&
      href({
        ...chosen,
        ...selection,
        ...(page.website && !chosen && { seite: 'beitraege' }),
        cursor: posts.next_cursor,
      }),
  };
  const post = beitrag ? posts.items[0] : undefined;
  if (beitrag && !post) notFound();
  const comments =
    post?.has_access && post.comments_enabled && page.website?.site.article?.forum !== false
      ? await serverApi<CommentPage>(`/posts/${post.id}/comments?${query}`, 'null')
      : null;
  const keep =
    typeof beitrag === 'string'
      ? { beitrag }
      : typeof produkt === 'string'
        ? { produkt }
        : typeof paket === 'string'
          ? { bundle: paket }
          : typeof kurs === 'string'
            ? { kurs }
            : { ...chosen, ...selection, seite: slug };
  const roles = ['visitor', 'follower', ...data.tiers.map((x) => x.id)];
  const shared = { page: websiteTheme(page), t, locale, links, preview: true };
  return (
    <AreaProvider data={data}>
      <FanView
        role={role}
        phone={phone}
        href={{
          role: Object.fromEntries(roles.map((x) => [x, href({ als: x, ...keep })])),
          wide: href({ breite: undefined, ...keep }),
          phone: href({ breite: 'handy', ...keep }),
        }}
      >
        {post ? (
          <SitePost
            post={post}
            recommendations={'recommendations' in posts ? posts.recommendations : undefined}
            collections={collections}
            comments={comments}
            previewQuery={query}
            {...shared}
          />
        ) : product ? (
          <SiteProduct product={product} {...shared} />
        ) : bundle ? (
          <SiteBundle bundle={bundle} {...shared} />
        ) : course ? (
          <SiteCourse course={course} {...shared} />
        ) : chosen ? (
          <SiteList posts={posts.items} filter={chosen} collection={collection} {...shared} />
        ) : (
          <Site
            websiteSlug={slug}
            archive={selection && 'facets' in posts ? { selection, results: posts } : undefined}
            posts={posts.items}
            collections={collections}
            football={football?.items}
            {...shared}
          />
        )}
      </FanView>
    </AreaProvider>
  );
}
