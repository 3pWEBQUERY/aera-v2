import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Posts } from '@/components/studio/posts';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { POST_FILTERS } from '@/lib/post-filters';
import { getMessages } from '@/lib/server';
import { loadPosts } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.posts };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { status, suche, cursor } = await searchParams;
  const data = await loadArea('/studio/beitraege');
  const filter = POST_FILTERS.find((key) => key === status) ?? 'all';
  const query = typeof suche === 'string' ? suche.trim().slice(0, 120) : '';
  const from = typeof cursor === 'string' ? cursor : undefined;
  const { items, next_cursor } = await loadPosts({
    status: filter === 'all' ? undefined : filter,
    query,
    cursor: from,
  });
  return (
    <AreaProvider data={data}>
      <Posts posts={items} filter={filter} query={query} older={next_cursor} paged={from !== undefined} />
    </AreaProvider>
  );
}
