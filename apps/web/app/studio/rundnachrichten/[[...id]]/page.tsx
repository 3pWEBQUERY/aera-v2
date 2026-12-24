import { memberFilter } from '@aera/core/members';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { BroadcastDetail, Broadcasts } from '@/components/studio/broadcasts';
import { BroadcastEditor } from '@/components/studio/broadcast-editor';
import { loadArea } from '@/lib/area';
import { fromAddress } from '@/lib/members';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadBroadcast, loadBroadcasts, loadSegments } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.broadcasts };
}

interface Props {
  params: Promise<{ id?: string[] }>;
  searchParams: SearchParams;
}

export default async function Page({ params, searchParams }: Props) {
  const [{ id: path = [] }, query] = await Promise.all([params, searchParams]);
  if (path.length > 1) notFound();
  const id = path[0];
  const data = await loadArea(['/studio/rundnachrichten', ...path].join('/'));
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  if (!id) {
    const { items, next_cursor } = await loadBroadcasts(cursor);
    return (
      <AreaProvider data={data}>
        <Broadcasts broadcasts={items} older={next_cursor} paged={cursor !== undefined} />
      </AreaProvider>
    );
  }
  const [broadcast, segments] = await Promise.all([
    id === 'neu' ? undefined : loadBroadcast(id),
    loadSegments(),
  ]);
  const open = !broadcast || ['scheduled', 'failed'].includes(broadcast.status);
  return (
    <AreaProvider data={data}>
      {open ? (
        <BroadcastEditor
          key={id}
          broadcast={broadcast}
          segments={segments}
          start={memberFilter.catch({}).parse(fromAddress(query))}
        />
      ) : (
        <BroadcastDetail broadcast={broadcast} />
      )}
    </AreaProvider>
  );
}
