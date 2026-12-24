import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WikiView } from '@/components/forum/wiki';
import { moderates } from '@/lib/community';
import { loadWiki } from '@/lib/forum';
import { forumMetadata } from '@/lib/seo';
import { getMessages } from '@/lib/server';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from '../../shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const [page, { forum }, { forum: w }] = await Promise.all([
    loadSite(handle),
    loadWiki(handle, slug),
    getMessages(),
  ]);
  return forumMetadata(page, page.url, {
    title: w.wiki.of(forum.name),
    description: w.wiki.about(forum.name),
    path: `/forum/${slug}/wiki`,
    image: forum.cover,
    hidden: !forum.has_wiki,
  });
}

export default async function Page({ params }: Props) {
  const { handle, slug } = await params;
  const [{ shared }, data] = await Promise.all([forumShared(handle), loadWiki(handle, slug)]);
  // Leer sehen sie nur, die sie schreiben können.
  if (data.forum.can_read && !data.forum.has_wiki && !moderates(data.viewer)) notFound();
  return (
    <ForumMain shared={shared}>
      <WikiView data={data} {...shared} />
    </ForumMain>
  );
}
