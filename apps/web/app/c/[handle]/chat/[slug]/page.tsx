import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RoomIcon } from '@/components/chat/room-icon';
import { Chat } from '@/components/chat/chat';
import { BanNote } from '@/components/forum/overview';
import { ForumGate } from '@/components/forum/gate';
import { ForumFrame } from '@/components/forum/parts';
import { loadChats, loadMessage, loadMessages } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { forumMetadata } from '@/lib/seo';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from '../../forum/shell';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const [page, chats, query] = await Promise.all([loadSite(handle), loadChats(handle), searchParams]);
  const forum = chats.items.find((item) => item.slug === slug) ?? notFound();
  return forumMetadata(page, page.url, {
    title: forum.name,
    description: forum.description,
    path: `/chat/${slug}`,
    image: forum.cover,
    hidden: Object.keys(query).length > 0,
  });
}

/** Verlauf für den Anfang: die neusten Nachrichten oder die Stelle, auf die ein Link zeigt. */
async function opening(forumId: string, asked: string) {
  const message = asked ? await loadMessage(forumId, asked) : null;
  if (!message) return { first: { ...(await loadMessages(forumId)), newer: false } };
  const root = message.parent_id ?? message.id;
  const [parent, before, after, replies] = await Promise.all([
    message.parent_id ? loadMessage(forumId, root) : message,
    loadMessages(forumId, { before: root, limit: '20' }),
    loadMessages(forumId, { from: root }),
    message.parent_id || message.reply_count
      ? loadMessages(forumId, { parent_id: root, limit: '100' })
      : null,
  ]);
  return {
    first: { items: [...before.items, ...after.items], more: before.more, newer: after.more },
    open: parent && replies ? { parent, replies } : undefined,
    marked: message.id,
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { handle, slug } = await params;
  const { shared, forums } = await forumShared(handle, 'chat');
  const { links, t, locale } = shared;
  const { viewer, items } = forums;
  const forum = items.find((item) => item.slug === slug) ?? notFound();
  const path = `/chat/${slug}`;
  const start = forum.can_read ? await opening(forum.id, textParam((await searchParams).nachricht)) : null;
  return (
    <ForumMain shared={shared}>
      <ForumFrame
        {...shared}
        path={path}
        trail={start ? undefined : [{ label: t.chat.title, href: links.chat! }]}
        wide
      >
        <BanNote viewer={viewer} t={t} locale={locale} />
        {start ? (
          <Chat
            key={forum.id}
            zone={shared.zone}
            {...start}
            chats={items}
            forum={forum}
            viewer={viewer}
            handle={handle}
            home={links.chat!}
            base={`${links.chat}/${slug}`}
            signIn={links.enter?.(path) ?? null}
            report={links.report?.(path) ?? ''}
          />
        ) : (
          <>
            <h1 className="chat-gated-title">
              <RoomIcon icon={forum.icon} size={24} />
              {forum.name}
            </h1>
            {forum.description && <p className="cp-text">{forum.description}</p>}
            {forum.rules && (
              <details className="forum-rules">
                <summary>{t.chat.rules}</summary>
                <p>{forum.rules}</p>
              </details>
            )}
            <ForumGate {...shared} title={t.forum.gate.read} offer={forum.offers.read} />
          </>
        )}
        {start && viewer.user_id && !viewer.ban && !forum.can_comment && forum.offers.comment && (
          <ForumGate {...shared} title={t.forum.gate.comment} offer={forum.offers.comment} />
        )}
      </ForumFrame>
    </ForumMain>
  );
}
