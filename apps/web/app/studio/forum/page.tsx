import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Forums } from '@/components/studio/forums';
import { loadArea } from '@/lib/area';
import type { QueueItem } from '@/lib/community';
import { loadForumSettings } from '@/lib/forum';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.forum };
}

export default async function Page() {
  const [data, forums] = await Promise.all([loadArea('/studio/forum'), loadForumSettings()]);
  const { handle, status } = data.creator;
  const waits = async (kind: QueueItem['status'] | 'reported') =>
    Boolean(
      (await serverApi<ApiPage<QueueItem>>(`/creators/${handle}/moderation/queue?status=${kind}&limit=1`))
        ?.items.length,
    );
  // Ohne veröffentlichte Seite gibt es noch nichts zu moderieren.
  const [pending, reported] =
    status === 'published' && forums.length
      ? await Promise.all([waits('pending'), waits('reported')])
      : [false, false];
  return (
    <AreaProvider data={data}>
      <Forums forums={forums} pending={pending} reported={reported} />
    </AreaProvider>
  );
}
