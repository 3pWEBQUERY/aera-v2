import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { ShortLinks } from '@/components/studio/short-links';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostDraft, TrackingLink } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.tracking };
}

export default async function Page() {
  const data = await loadArea('/studio/kurzlinks');
  const [links, posts] = await Promise.all([
    serverApi<ApiPage<TrackingLink>>('/tracking-links?limit=100'),
    serverApi<ApiPage<PostDraft>>('/posts?status=published&limit=100'),
  ]);
  if (!links || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <ShortLinks first={links} posts={posts.items} />
    </AreaProvider>
  );
}
