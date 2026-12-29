'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { withQuery, type ChatMessage, type ChatPage, type Forum, type ForumList } from '@/lib/community';
import { useRealtime } from '@/lib/realtime';
import { Dialog } from '../dialog';
import { useSaid } from '../forum/said';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { RichText } from '../rich-text';
import { Tooltip } from '../tooltip';
import { useAction } from '../use-action';
import { ChatLog, type ChatProps } from './log';
import type { ChatState } from './messages';
import { RoomIcon } from './room-icon';

/** Ein Kanal: links alle Kanäle, in der Mitte der Verlauf, rechts die offene Unterhaltung (C-1, C-2). */
export function Chat({
  chats,
  home,
  first,
  open,
  marked,
  ...props
}: Omit<ChatProps, 'say' | 'copyLink'> & {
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
  const items = useChannels(chats, forum.id, handle, viewer.user_id !== null);
  const single = items.length < 2;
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
  // Immer auf den aktuellen Host verlinken, auch aus einer geöffneten Antwort heraus.
  const copyLink = async (messageId?: string) => {
    const url = new URL(location.pathname, location.origin);
    if (messageId) url.searchParams.set('nachricht', messageId);
    try {
      await navigator.clipboard.writeText(url.href);
      say(c.copied);
    } catch {
      say(t.area.copyFailed(url.href));
    }
  };
  const shared = { ...props, say, copyLink, needsName, onNamed: () => setNeedsName(false) };
  return (
    <div className={talk ? 'chat with-talk' : 'chat'} data-single={single || undefined}>
      {!single && <Channels items={items} home={home} forum={forum} />}
      <section className="chat-main" aria-label={forum.name}>
        <ChannelHeader forum={forum} copyLink={copyLink} home={single ? home : undefined} />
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

function ChannelHeader({ forum, copyLink, home }: Pick<ChatProps, 'forum' | 'copyLink'> & { home?: string }) {
  const t = useMessages();
  const c = t.chat;
  const [info, setInfo] = useState(false);
  const details = Boolean(forum.description || forum.rules);
  return (
    <header className="chat-heading">
      {home && (
        <Tooltip text={c.channels}>
          <Link href={home} prefetch={false} className="icon-btn chat-back" aria-label={c.channels}>
            <Icon name="left" size={19} />
          </Link>
        </Tooltip>
      )}
      <span className="chat-symbol" aria-hidden="true">
        <RoomIcon icon={forum.icon} size={23} />
      </span>
      <div className="chat-heading-copy">
        <h1>{forum.name}</h1>
        <p>
          <Icon name={forum.read_public ? 'globe' : 'lock'} size={14} />
          {forum.read_public ? c.publicRoom : c.privateRoom}
          {forum.description && <span>{forum.description}</span>}
        </p>
      </div>
      <Tooltip text={c.copyLink}>
        <button type="button" className="icon-btn" aria-label={c.copyLink} onClick={() => void copyLink()}>
          <Icon name="link" size={19} />
        </button>
      </Tooltip>
      {details && (
        <Tooltip text={c.roomInfo}>
          <button
            type="button"
            className="icon-btn"
            aria-label={c.roomInfo}
            aria-haspopup="dialog"
            onClick={() => setInfo(true)}
          >
            <Icon name="info" />
          </button>
        </Tooltip>
      )}
      {info && (
        <Dialog title={forum.name} onClose={() => setInfo(false)}>
          {forum.description && <p className="cp-text">{forum.description}</p>}
          {forum.rules && (
            <div className="stack">
              <h3>{c.rules}</h3>
              <p className="cp-text">{forum.rules}</p>
            </div>
          )}
          <button className="btn" type="button" onClick={() => setInfo(false)}>
            {t.area.close}
          </button>
        </Dialog>
      )}
    </header>
  );
}

/** Alle Kanäle dieser Seite. Ungelesenes zählt mit, solange die Seite offen ist. */
function useChannels(chats: Forum[], current: string, handle: string, signedIn: boolean) {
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
      if (event.type === 'resume' || (event.type === 'chat' && event.forum_id !== current)) count();
    },
    signedIn,
    handle,
  );
  return items;
}

function Channels({ items, home, forum }: { items: Forum[]; home: string; forum: Forum }) {
  const t = useMessages();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Nur die Kanalleiste verschieben. Der Nachrichtenverlauf behält seine Position.
    const rail = list.current;
    const active = rail?.querySelector<HTMLElement>('[aria-current]');
    if (!rail || !active) return;
    if (rail.scrollWidth > rail.clientWidth) rail.scrollLeft = active.offsetLeft - 8;
    if (rail.scrollHeight > rail.clientHeight) rail.scrollTop = active.offsetTop - 8;
  }, [forum.id]);
  return (
    <nav className="chat-list" aria-label={t.chat.channels}>
      <Link prefetch={false} className="chat-index" href={home}>
        <Icon name="left" size={18} />
        {t.chat.channels}
        <span aria-hidden="true">{items.length}</span>
      </Link>
      <ul ref={list}>
        {items.map((item) => (
          <li key={item.id}>
            <Link
              prefetch={false}
              href={`${home}/${item.slug}`}
              aria-current={item.id === forum.id ? 'page' : undefined}
            >
              <span className="chat-list-icon" aria-hidden="true">
                {item.can_read ? <RoomIcon icon={item.icon} size={19} /> : <Icon name="lock" size={17} />}
              </span>
              <span className="chat-name">{item.name}</span>
              {item.id === forum.id && <Icon name="right" size={15} />}
              {!item.can_read && <span className="vh">{t.chat.locked}</span>}
              {item.unread > 0 && item.id !== forum.id && (
                <b className="count">
                  {item.unread > 99 ? '99+' : item.unread}
                  <span className="vh"> {t.chat.unread}</span>
                </b>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
