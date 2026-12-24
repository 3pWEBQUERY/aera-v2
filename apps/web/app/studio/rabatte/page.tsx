import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Promos } from '@/components/studio/promos';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostDraft, PromoCode } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).promos.title };
}

export default async function Page() {
  const data = await loadArea('/studio/rabatte');
  const [promos, posts] = await Promise.all([
    serverApi<ApiPage<PromoCode>>('/promo-codes?limit=100'),
    serverApi<ApiPage<PostDraft>>('/posts?status=published&limit=100'),
  ]);
  if (!promos || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <Promos first={promos} posts={posts.items} />
    </AreaProvider>
  );
}
