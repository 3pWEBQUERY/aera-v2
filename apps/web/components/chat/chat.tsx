'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { withQuery, type ChatMessage, type ChatPage, type Forum, type ForumList } from '@/lib/community';
import { useRealtime } from '@/lib/realtime';
import { useSaid } from '../forum/said';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { RichText } from '../rich-text';
import { useAction } from '../use-action';
import { ChatLog, type ChatProps } from './log';
import type { ChatState } from './messages';

/** Ein Kanal: links alle Kanäle, in der Mitte der Verlauf, rechts die offene Unterhaltung (C-1, C-2). */
export function Chat({
  chats,
  home,
  first,
  open,
  marked,
  ...props
}: Omit<ChatProps, 'say'> & {
  chats: Forum[];
  /** Adresse der Übersicht. */
  home: string;
  first: ChatState;
  /** Unterhaltung, die beim Öffnen schon offen ist. */
  open?: { parent: ChatMessage; replies: ChatPage };
  marked?: string;
}) {
  const { forum, viewer, handle, base } = props;
  const t = useMessages();
  const c = t.chat;
  const [talk, setTalk] = useState(open);
  const [needsName, setNeedsName] = useState(viewer.needs_name);
  const [toast, say] = useSaid();
  const { run, error } = useAction();
  const back = useRef<HTMLElement>(null);

  const reply = (parent: ChatMessage) => {
    back.current = document.activeElement as HTMLElement;
    void run('talk', async () => {
      const replies = await api<ChatPage>(
        'GET',
        withQuery(`/chats/${forum.id}/messages`, { parent_id: parent.id }),
      );
      setTalk({ parent, replies });
      history.replaceState(null, '', `${location.pathname}?nachricht=${parent.id}`);
    });
  };
  const close = () => {
    setTalk(undefined);
    history.replaceState(null, '', location.pathname);
    back.current?.focus();
  };
  const shared = { ...props, say, needsName, onNamed: () => setNeedsName(false) };
  return (
    <div className={talk ? 'chat with-talk' : 'chat'}>
      <Channels chats={chats} home={home} forum={forum} handle={handle} signedIn={viewer.user_id !== null} />
      <section className="chat-main" aria-label={forum.name}>
        <ChatLog {...shared} first={first} marked={marked} onReply={reply} />
        <p className="err talk-err" role="alert">
          {error}
        </p>
      </section>
      {talk && (
        <section
          className="chat-talk"
          aria-label={c.conversation}
          key={talk.parent.id}
          onKeyDown={(event) => event.key === 'Escape' && !event.defaultPrevented && close()}
        >
          <header className="talk-head">
            <h2>{c.conversation}</h2>
            <button type="button" className="icon-btn" aria-label={c.closeConversation} onClick={close}>
              <Icon name="close" size={18} />
            </button>
          </header>
          <blockquote className="chat-root">
            <strong>
              {talk.parent.author?.name || (talk.parent.author ? t.comments.unnamed : c.gone.deleted)}
            </strong>
            <RichText blocks={talk.parent.blocks} />
            {talk.parent.media.length > 0 && (
              <p className="sub">{t.forum.moderation.images(talk.parent.media.length)}</p>
            )}
          </blockquote>
          <ChatLog
            {...shared}
            base={`${base}?nachricht=${talk.parent.id}`}
            first={{ ...talk.replies, newer: false }}
            parent={talk.parent}
            marked={marked}
          />
        </section>
      )}
      {toast}
    </div>
  );
}

/** Alle Kanäle dieser Seite. Ungelesenes zählt mit, solange die Seite offen ist. */
function Channels({
  chats,
  home,
  forum,
  handle,
  signedIn,
}: {
  chats: Forum[];
  home: string;
  forum: Forum;
  handle: string;
  signedIn: boolean;
}) {
  const t = useMessages();
  const [items, setItems] = useState(chats);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const count = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api<ForumList>('GET', `/creators/${handle}/forums?kind=chat`).then(
        (list) => setItems(list.items),
        () => {},
      );
    }, 1500);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useRealtime(
    (event) => {
      if (event.type === 'resume' || (event.type === 'chat' && event.forum_id !== forum.id)) count();
    },
    signedIn,
    handle,
  );
  return (
    <nav className="chat-list" aria-label={t.chat.channels}>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <a href={`${home}/${item.slug}`} aria-current={item.id === forum.id ? 'page' : undefined}>
              <span aria-hidden="true">
                {item.icon ?? (item.can_read ? '#' : <Icon name="lock" size={16} />)}
              </span>
              <span className="chat-name">{item.name}</span>
              {!item.can_read && <span className="vh">{t.chat.locked}</span>}
              {item.unread > 0 && item.id !== forum.id && (
                <b className="count">
                  {item.unread > 99 ? '99+' : item.unread}
                  <span className="vh"> {t.chat.unread}</span>
                </b>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
