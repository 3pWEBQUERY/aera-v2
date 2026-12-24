import type { Metadata } from 'next';
import { ForumThreadView } from '@/components/forum/thread';
import { StructuredData } from '@/components/structured-data';
import { COMMENT_PARAMS, fromParam, QUESTION_PARAMS } from '@/lib/community';
import { loadForumComments, loadThread } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { forumMetadata, threadData } from '@/lib/seo';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from '../../shell';

interface Props {
  params: Promise<{ handle: string; slug: string; thread: string }>;
  searchParams: SearchParams;
}
const UUID = /^[0-9a-f-]{36}$/;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { handle, slug, thread: name } = await params;
  const [page, { thread }, query] = await Promise.all([
    loadSite(handle),
    loadThread(handle, slug, name),
    searchParams,
  ]);
  return forumMetadata(page, page.url, {
    title: thread.title,
    // Gesperrtes liefert die API hier leer.
    description: thread.excerpt,
    path: `/forum/${thread.forum.slug}/${thread.slug}`,
    published: thread.created_at,
    hidden: thread.status !== 'visible' || Object.keys(query).length > 0,
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { handle, slug, thread: name } = await params;
  const query = await searchParams;
  const [{ shared, forums }, data] = await Promise.all([forumShared(handle), loadThread(handle, slug, name)]);
  const { thread } = data;
  const sort = fromParam(COMMENT_PARAMS, query.antworten, 'best');
  const filter = thread.round ? fromParam(QUESTION_PARAMS, query.fragen, 'all') : 'all';
  const asked = textParam(query.ast);
  const branch = UUID.test(asked) ? asked : undefined;
  const choice = [
    ['sort', sort],
    ['parent_id', branch ?? ''],
    ['questions', filter === 'all' ? '' : filter],
  ].filter(([, value]) => value);
  const comments = thread.locked ? null : await loadForumComments(thread.id, Object.fromEntries(choice));
  const { page } = shared;
  return (
    <ForumMain shared={shared}>
      {thread.status === 'visible' && (
        <StructuredData
          data={threadData(
            page,
            data,
            comments?.items ?? [],
            page.url,
            `${page.url}/forum/${thread.forum.slug}/${thread.slug}`,
          )}
        />
      )}
      <ForumThreadView
        {...shared}
        data={data}
        forums={forums.items}
        comments={comments}
        sort={sort}
        filter={filter}
        branch={branch}
      />
    </ForumMain>
  );
}
