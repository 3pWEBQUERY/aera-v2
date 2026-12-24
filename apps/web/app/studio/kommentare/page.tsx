import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { StudioComments } from '@/components/studio/comments';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadComments } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.comments };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { filter, cursor } = await searchParams;
  const data = await loadArea('/studio/kommentare');
  const hidden = filter === 'verborgen';
  const from = typeof cursor === 'string' ? cursor : undefined;
  const { items, next_cursor } = await loadComments(hidden ? 'hidden' : 'all', from);
  return (
    <AreaProvider data={data}>
      <StudioComments items={items} hidden={hidden} older={next_cursor} paged={from !== undefined} />
    </AreaProvider>
  );
}
