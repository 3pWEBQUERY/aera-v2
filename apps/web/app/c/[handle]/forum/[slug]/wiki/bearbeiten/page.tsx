import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { WikiFrame } from '@/components/forum/wiki';
import { WikiEditor } from '@/components/forum/wiki-editor';
import { moderates } from '@/lib/community';
import { loadWiki, loadWikiRevision } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { ForumMain, forumShared } from '../../../shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.wiki.write, robots: { index: false } };
}

export default async function Page({ params, searchParams }: Props) {
  const { handle, slug } = await params;
  const asked = textParam((await searchParams).fassung);
  const [{ shared }, { forum, viewer, wiki }] = await Promise.all([
    forumShared(handle),
    loadWiki(handle, slug),
  ]);
  if (!viewer.user_id && shared.links.enter) redirect(shared.links.enter(`/forum/${slug}/wiki/bearbeiten`));
  if (!moderates(viewer)) notFound();
  const old = /^\d{1,9}$/.test(asked) ? await loadWikiRevision(forum.id, asked) : null;
  const w = shared.t.forum.wiki;
  return (
    <ForumMain shared={shared}>
      <WikiFrame forum={forum} part="/bearbeiten" {...shared}>
        <h1>{w.of(forum.name)}</h1>
        {old && <p className="notice">{w.restoring(old.revision)}</p>}
        <WikiEditor forumId={forum.id} initial={(old ?? wiki)?.blocks ?? []} revision={wiki?.revision ?? 0} />
      </WikiFrame>
    </ForumMain>
  );
}
