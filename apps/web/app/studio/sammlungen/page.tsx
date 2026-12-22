import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Collections } from '@/components/studio/collections';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadAllPosts } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.collections };
}

export default async function Page() {
  const data = await loadArea('/studio/sammlungen');
  return (
    <AreaProvider data={data}>
      <Collections posts={await loadAllPosts()} />
    </AreaProvider>
  );
}
