import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Campaigns } from '@/components/studio/campaigns';
import { loadArea } from '@/lib/area';
import { webOrigin } from '@/lib/config';
import { getMessages, serverApi } from '@/lib/server';
import { loadAllPosts } from '@/lib/studio';
import type { Campaign } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.campaigns };
}

export default async function Page() {
  const data = await loadArea('/studio/aktionsseiten');
  const [list, posts] = await Promise.all([serverApi<{ items: Campaign[] }>('/campaigns'), loadAllPosts()]);
  if (!list) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Campaigns
        first={list.items}
        posts={posts.filter((post) => post.access.some((rule) => rule.kind === 'purchase'))}
        home={creatorUrl(webOrigin(), data.creator.handle)}
      />
    </AreaProvider>
  );
}
