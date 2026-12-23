import { linkPageUrl } from '@aera/core/link-page';
import { addDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Links } from '@/components/studio/links';
import { loadArea } from '@/lib/area';
import { linkOrigin } from '@/lib/config';
import { LINK_PARTS, type LinkPart } from '@/lib/link-blocks';
import type { SearchParams } from '@/lib/paths';
import { getMessages, serverApi } from '@/lib/server';
import type {
  LinkBooking,
  LinkPage,
  LinkPageName,
  LinkPageStats,
  LinkRequests,
  Page as ApiPage,
  PostView,
  PublicPage,
} from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.links };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { teil, seite } = await searchParams;
  const slug = typeof seite === 'string' ? seite : '';
  const data = await loadArea('/studio/links');
  const { handle, url } = data.creator;
  const query = new URLSearchParams({ slug }).toString();
  const path = `/creators/${handle}`;
  const to = toLocal(new Date(), data.user.time_zone).day;
  const [view, page, posts, stats, requests, pages, bookings] = await Promise.all([
    serverApi<Omit<PublicPage, 'page'>>(`${path}?${query}&page=links&preview_as=visitor`),
    serverApi<LinkPage>(`/pages/links?${query}`),
    serverApi<ApiPage<PostView>>(`${path}/posts?preview_as=visitor&limit=3`),
    serverApi<LinkPageStats>(`/link-page/stats?from=${addDays(to, -29)}&to=${to}&${query}`),
    serverApi<LinkRequests>('/link-page/requests'),
    serverApi<LinkPageName[]>('/link-pages'),
    serverApi<LinkBooking[]>('/link-page/bookings'),
  ]);
  if (!view || !page || !posts || !stats || !requests || !pages || !bookings) notFound();
  const start = (Object.keys(LINK_PARTS) as LinkPart[]).find((key) => LINK_PARTS[key] === teil) ?? 'blocks';
  return (
    <AreaProvider data={data}>
      {/* Die öffentliche Fassung nennt nur sichtbare Bausteine; bearbeiten lassen sich alle. */}
      <Links
        key={slug}
        slug={slug}
        pages={pages}
        page={{ ...view, page }}
        posts={posts.items}
        stats={stats}
        requests={requests}
        bookings={bookings}
        address={linkPageUrl(linkOrigin(), handle, url)}
        start={start}
      />
    </AreaProvider>
  );
}
