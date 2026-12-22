import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Design } from '@/components/studio/design';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostView, PublicPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.design };
}

export default async function Page() {
  const data = await loadArea('/studio/design');
  const path = `/creators/${data.creator.handle}`;
  const [page, posts] = await Promise.all([
    serverApi<PublicPage>(`${path}?preview_as=visitor`),
    serverApi<ApiPage<PostView>>(`${path}/posts?preview_as=visitor&limit=4`),
  ]);
  if (!page || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <Design page={page} posts={posts.items} />
    </AreaProvider>
  );
}
