import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { StudioComments } from '@/components/studio/comments';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { COMMENT_VIEWS, type CommunityBan } from '@/lib/community';
import { getMessages, serverApi } from '@/lib/server';
import { loadComments } from '@/lib/studio';
import type { Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.comments };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { filter, cursor } = await searchParams;
  const data = await loadArea('/studio/kommentare');
  const view = COMMENT_VIEWS.find(([, name]) => name === filter)?.[0] ?? 'all';
  const from = typeof cursor === 'string' ? cursor : undefined;
  const bans =
    view === 'bans'
      ? await serverApi<ApiPage<CommunityBan>>(`/creators/${data.creator.handle}/moderation/bans`)
      : null;
  const { items, next_cursor } =
    view === 'bans' ? { items: [], next_cursor: null } : await loadComments(view, from);
  return (
    <AreaProvider data={data}>
      <StudioComments
        key={view}
        view={view}
        items={items}
        bans={bans}
        older={next_cursor}
        paged={from !== undefined}
      />
    </AreaProvider>
  );
}
