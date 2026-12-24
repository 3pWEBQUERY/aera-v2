import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ForumGate } from '@/components/forum/gate';
import { NewThread } from '@/components/forum/new-thread';
import { BanNote } from '@/components/forum/overview';
import { ForumFrame } from '@/components/forum/parts';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PostDraft } from '@/lib/types';
import { ForumMain, forumShared } from '../../shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.write, robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { handle, slug } = await params;
  const { shared, forums } = await forumShared(handle);
  const { links, t, locale } = shared;
  const { viewer } = forums;
  const forum = forums.items.find((item) => item.slug === slug) ?? notFound();
  const path = `/forum/${slug}/neu`;
  if (!viewer.user_id && links.enter) redirect(links.enter(path));
  const posts =
    viewer.role === 'creator'
      ? ((await serverApi<ApiPage<PostDraft>>('/posts?status=published&limit=100'))?.items ?? [])
      : [];
  return (
    <ForumMain shared={shared}>
      <ForumFrame
        {...shared}
        path={path}
        trail={[
          { label: t.forum.title, href: links.forum! },
          { label: forum.name, href: `${links.forum}/${slug}` },
        ]}
      >
        <h1>{t.forum.write}</h1>
        <BanNote viewer={viewer} t={t} locale={locale} />
        {forum.rules && (
          <details className="forum-rules">
            <summary>{t.forum.rules}</summary>
            <p>{forum.rules}</p>
          </details>
        )}
        {forum.can_thread ? (
          <NewThread
            forum={forum}
            home={links.forum!}
            needsName={viewer.needs_name}
            posts={posts.map(({ id, title }) => ({ id, title }))}
            owner={
              viewer.role === 'creator'
                ? { zone: shared.zone, currency: shared.page.creator.default_currency }
                : null
            }
          />
        ) : (
          !viewer.ban && <ForumGate {...shared} title={t.forum.gate.thread} offer={forum.offers.thread} />
        )}
      </ForumFrame>
    </ForumMain>
  );
}
