import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { FanView } from '@/components/area/fan-view';
import { Site, SitePost, type SiteLinks } from '@/components/site';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getLocale, getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostView, PublicPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.asFan };
}

/** Als Fan ansehen. Rolle, Breite und Beitrag stehen in der Adresse. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { als, breite, beitrag, cursor } = await searchParams;
  const data = await loadArea('/seite/ansicht');
  const tier = data.tiers.find((x) => x.id === als && x.status === 'published');
  const role = tier?.id ?? (als === 'follower' ? 'follower' : 'visitor');
  const phone = breite === 'handy';
  const query = tier ? `preview_as=tier&tier_id=${tier.id}` : `preview_as=${role}`;
  const path = `/creators/${data.creator.handle}`;
  const filter =
    typeof beitrag === 'string'
      ? `&slug=${encodeURIComponent(beitrag)}`
      : typeof cursor === 'string'
        ? `&cursor=${encodeURIComponent(cursor)}`
        : '';
  const [t, locale, page, posts] = await Promise.all([
    getMessages(),
    getLocale(),
    serverApi<PublicPage>(`${path}?${query}`),
    serverApi<ApiPage<PostView>>(`${path}/posts?${query}${filter}`),
  ]);
  if (!page || !posts) notFound();

  const href = (change: Record<string, string | undefined>) => {
    const values = { als: role, breite: phone ? 'handy' : undefined, ...change };
    const params = new URLSearchParams(
      Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1])),
    );
    return `/seite/ansicht?${params}`;
  };
  const links: SiteLinks = {
    home: href({}),
    post: (slug) => href({ beitrag: slug }),
    follow: null,
    signIn: () => null,
    older: posts.next_cursor && href({ cursor: posts.next_cursor }),
  };
  const post = beitrag ? posts.items[0] : undefined;
  if (beitrag && !post) notFound();
  const keep = typeof beitrag === 'string' ? { beitrag } : {};
  const roles = ['visitor', 'follower', ...data.tiers.map((x) => x.id)];
  const shared = { page, t, locale, links, preview: true };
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
        {post ? <SitePost post={post} {...shared} /> : <Site posts={posts.items} {...shared} />}
      </FanView>
    </AreaProvider>
  );
}
