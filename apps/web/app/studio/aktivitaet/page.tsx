import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { ActivityPage } from '@/components/studio/activity';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadActivity } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.board.activity };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor } = await searchParams;
  const data = await loadArea('/studio/aktivitaet');
  const from = typeof cursor === 'string' ? cursor : undefined;
  const { items, next_cursor } = await loadActivity(25, from);
  return (
    <AreaProvider data={data}>
      <ActivityPage items={items} older={next_cursor} paged={from !== undefined} />
    </AreaProvider>
  );
}
