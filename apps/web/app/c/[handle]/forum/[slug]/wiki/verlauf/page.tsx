import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WikiHistory } from '@/components/forum/wiki';
import { moderates } from '@/lib/community';
import { loadWiki, loadWikiRevision, loadWikiRevisions } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { ForumMain, forumShared } from '../../../shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.wiki.history, robots: { index: false } };
}

export default async function Page({ params, searchParams }: Props) {
  const { handle, slug } = await params;
  const asked = textParam((await searchParams).fassung);
  const [{ shared }, { forum, viewer }] = await Promise.all([forumShared(handle), loadWiki(handle, slug)]);
  if (!moderates(viewer)) notFound();
  const [revisions, shown] = await Promise.all([
    loadWikiRevisions(forum.id),
    /^\d{1,9}$/.test(asked) ? loadWikiRevision(forum.id, asked) : null,
  ]);
  return (
    <ForumMain shared={shared}>
      <WikiHistory forum={forum} revisions={revisions} shown={shown} {...shared} />
    </ForumMain>
  );
}
