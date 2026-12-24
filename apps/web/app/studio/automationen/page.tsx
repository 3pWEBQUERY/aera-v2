import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Automations } from '@/components/studio/automations';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Automation, Page as ApiPage, PostDraft } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.automations };
}

export default async function Page() {
  const data = await loadArea('/studio/automationen');
  const [list, posts] = await Promise.all([
    serverApi<{ items: Automation[]; limit: number }>('/automations'),
    serverApi<ApiPage<PostDraft>>('/posts?status=published&limit=100'),
  ]);
  if (!list || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <Automations items={list.items} limit={list.limit} posts={posts.items} />
    </AreaProvider>
  );
}
