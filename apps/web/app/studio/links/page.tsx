import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Links } from '@/components/studio/links';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { LinkPage, Page as ApiPage, PostView, PublicPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.links };
}

export default async function Page() {
  const data = await loadArea('/studio/links');
  const path = `/creators/${data.creator.handle}`;
  const [view, page, posts] = await Promise.all([
    serverApi<Omit<PublicPage, 'page'>>(`${path}?page=links&preview_as=visitor`),
    serverApi<LinkPage>('/pages/links'),
    serverApi<ApiPage<PostView>>(`${path}/posts?preview_as=visitor&limit=3`),
  ]);
  if (!view || !page || !posts) notFound();
  return (
    <AreaProvider data={data}>
      {/* Die öffentliche Fassung nennt nur sichtbare Abschnitte; bearbeiten lassen sich alle. */}
      <Links page={{ ...view, page }} posts={posts.items} />
    </AreaProvider>
  );
}
