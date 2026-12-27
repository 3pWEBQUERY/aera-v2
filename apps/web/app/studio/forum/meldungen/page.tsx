import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { ForumReports } from '@/components/studio/forum-reports';
import { loadArea } from '@/lib/area';
import type { QueueItem } from '@/lib/community';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.inbox.reports };
}

export default async function Page() {
  const data = await loadArea('/studio/forum/meldungen');
  const queue = await serverApi<ApiPage<QueueItem>>(
    '/creators/' + data.creator.handle + '/moderation/queue?status=reported&channel=forum',
  );
  if (!queue) notFound();
  return (
    <AreaProvider data={data}>
      <ForumReports first={queue} />
    </AreaProvider>
  );
}
