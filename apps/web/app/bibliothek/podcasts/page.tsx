import type { Metadata } from 'next';
import { FanShell } from '@/components/fan-shell';
import { Podcasts } from '@/components/podcasts';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { PodcastFeed } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).podcasts.title };
}

/** Private Podcast-Feeds (I-9). */
export default async function Page() {
  const user = await requireUser('/bibliothek/podcasts');
  const [t, feeds] = await Promise.all([
    getMessages(),
    serverApi<{ items: PodcastFeed[] }>('/library/podcasts'),
  ]);
  return (
    <FanShell view="library" user={user} title={t.podcasts.title}>
      <Podcasts feeds={feeds?.items ?? []} />
    </FanShell>
  );
}
