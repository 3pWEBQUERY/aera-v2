import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { PostStatsPage } from '@/components/studio/stats';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadPostStats } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.stats };
}

export default async function Page({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  const data = await loadArea(`/studio/auswertungen/${encodeURIComponent(postId)}`);
  return (
    <AreaProvider data={data}>
      <PostStatsPage {...await loadPostStats(postId)} />
    </AreaProvider>
  );
}
