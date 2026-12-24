import type { Metadata } from 'next';
import { ForumFound, ForumOverview } from '@/components/forum/overview';
import { searchThreads } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { forumMetadata } from '@/lib/seo';
import { getMessages } from '@/lib/server';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from './shell';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [page, { forum }, query] = await Promise.all([
    loadSite((await params).handle),
    getMessages(),
    searchParams,
  ]);
  return forumMetadata(page, page.url, {
    title: forum.of(page.creator.name),
    path: '/forum',
    hidden: Boolean(query.suche || query.gespeichert),
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { handle } = await params;
  const query = await searchParams;
  const { shared, forums } = await forumShared(handle);
  const [word, cursor] = [textParam(query.suche).slice(0, 100), textParam(query.cursor)];
  const saved = query.gespeichert === 'ja' && forums.viewer.user_id !== null;
  const found =
    word || saved
      ? await searchThreads(handle, {
          ...(word ? { query: word } : { saved: 'true' }),
          ...(cursor && { cursor }),
        })
      : null;
  return (
    <ForumMain shared={shared}>
      {found ? (
        <ForumFound {...shared} found={found} viewer={forums.viewer} query={word || undefined} />
      ) : (
        <ForumOverview {...shared} forums={forums} />
      )}
    </ForumMain>
  );
}
