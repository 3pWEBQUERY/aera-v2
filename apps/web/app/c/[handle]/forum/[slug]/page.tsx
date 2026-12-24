import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ForumBoard, ForumFound } from '@/components/forum/overview';
import { fromParam, moderates, PERIOD_PARAMS, SORT_PARAMS } from '@/lib/community';
import { loadForums, loadRanking, loadThreads, searchThreads } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { forumMetadata } from '@/lib/seo';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from '../shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const [page, forums, query] = await Promise.all([loadSite(handle), loadForums(handle), searchParams]);
  const forum = forums.items.find((item) => item.slug === slug) ?? notFound();
  return forumMetadata(page, page.url, {
    title: forum.name,
    description: forum.description,
    path: `/forum/${slug}`,
    image: forum.cover,
    // Sortiert und gefiltert steht dasselbe da wie unter der Adresse ohne Zusatz.
    hidden: Object.keys(query).length > 0,
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { handle, slug } = await params;
  const query = await searchParams;
  const { shared, forums } = await forumShared(handle);
  const { viewer } = forums;
  const forum = forums.items.find((item) => item.slug === slug) ?? notFound();
  const [word, cursor, asked] = [query.suche, query.cursor, query.kennzeichen].map(textParam);
  if (word && forum.can_read) {
    const found = await searchThreads(handle, {
      query: word.slice(0, 100),
      forum_id: forum.id,
      ...(cursor && { cursor }),
    });
    return (
      <ForumMain shared={shared}>
        <ForumFound {...shared} found={found} viewer={viewer} query={word} forum={forum} />
      </ForumMain>
    );
  }
  const sort = fromParam(SORT_PARAMS, query.sortierung, 'hot');
  const period = fromParam(PERIOD_PARAMS, query.zeitraum, 'all');
  const flair = forum.flairs.find((item) => item.kind === 'thread' && item.id === asked)?.id;
  const [threads, ranking] = await Promise.all([
    forum.can_read || forum.titles_public
      ? loadThreads(forum.id, {
          sort,
          period,
          ...(flair && { flair_id: flair }),
          ...(cursor && { cursor }),
        })
      : null,
    forum.can_read && (forum.show_ranking || moderates(viewer)) ? loadRanking(forum.id) : null,
  ]);
  return (
    <ForumMain shared={shared}>
      <ForumBoard
        {...shared}
        forum={forum}
        viewer={viewer}
        threads={threads}
        ranking={ranking?.items ?? []}
        chosen={{ sort, period, flair }}
      />
    </ForumMain>
  );
}
