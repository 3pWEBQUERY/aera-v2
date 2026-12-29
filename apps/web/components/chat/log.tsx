'use client';
import { CHAT_REACTIONS } from '@aera/core/forum';
import { toLocal } from '@aera/core/time';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import {
  moderates,
  type ChatMessage,
  type CommunityAuthor,
  type CommunityViewer,
  type Forum,
} from '@/lib/community';
import { mediaPath } from '@/lib/images';
import { dayName } from '@/lib/post-time';
import { announce } from '@/lib/realtime';
import { Menu } from '../area/menu';
import { FlairDialog, hasMemberFlairs } from '../forum/flair';
import { MemberName } from '../forum/member';
import { BanDialog, ReasonDialog, ReportEntry } from '../forum/report';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { RichText } from '../rich-text';
import { useAction } from '../use-action';
import { ChatComposer, type Draft } from './composer';
import { useMessages as useChatMessages, type ChatState } from './messages';
import { ChatWelcome } from './welcome';

/** Näher beieinander tragen Nachrichten derselben Person nur einen Namen. */
const GROUP_MS = 5 * 60 * 1000;
/** So nah am Ende gilt als «liest mit»: Neues rückt nach. */
const NEAR_END = 80;

export interface ChatProps {
  forum: Forum;
  zone: string;
  viewer: CommunityViewer;
  handle: string;
  /** Adresse des Kanals. */
  base: string;
  signIn: string | null;
  /** Meldeformular der Plattform zum Kanal. */
  report: string;
  say: (text: string) => void;
  copyLink: (messageId?: string) => Promise<void>;
}
type Ask = { kind: 'report' | 'remove' | 'ban' | 'flair'; message: ChatMessage };

/** Verlauf eines Kanals oder einer Unterhaltung darin, mit dem Feld zum Schreiben. */
export function ChatLog({
  forum,
  viewer,
  zone,
  handle,
  base,
  signIn,
  report,
  say,
  copyLink,
  first,
  parent,
  marked,
  needsName,
  onNamed,
  onReply,
}: ChatProps & {
  first: ChatState;
  /** Nachricht, unter der diese Unterhaltung steht. */
  parent?: ChatMessage;
  /** Nachricht, auf die ein Link zeigt. */
  marked?: string;
  needsName: boolean;
  onNamed: () => void;
  /** Öffnet die Unterhaltung. */
  onReply?: (message: ChatMessage) => void;
}) {
  const t = useMessages();
  const { chat: c, forum: f } = t;
  const locale = useLocale();
  const signedIn = viewer.user_id !== null;
  const chat = useChatMessages({ forumId: forum.id, handle, parentId: parent?.id }, first, signedIn);
  const { items } = chat;
  const [editing, setEditing] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const { run, pending, error } = useAction();
  const moderator = moderates(viewer);
  const box = useRef<HTMLDivElement>(null);
  /** Abstand zum Ende, der beim nächsten Zeichnen gilt. Null hält unten fest, -1 lässt alles, wie es ist. */
  const keep = useRef(marked ? -1 : 0);

  const last = items.at(-1)?.id;
  const measure = () => {
    const { current } = box;
    if (current)
      keep.current = current.scrollHeight - current.scrollTop - current.clientHeight < NEAR_END ? 0 : -1;
  };
  useLayoutEffect(() => {
    const { current } = box;
    if (current && keep.current >= 0) current.scrollTop = current.scrollHeight - keep.current;
    measure();
  }, [items]);
  // Wer unten mitliest, bleibt unten, auch wenn ein Bild erscheint oder sich die Breite ändert.
  useEffect(() => {
    const { current } = box;
    if (!current) return;
    const watch = new ResizeObserver(() => {
      if (keep.current === 0) current.scrollTop = current.scrollHeight;
    });
    watch.observe(current);
    watch.observe(current.querySelector('[role=log]')!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (marked) document.getElementById(`nachricht-${marked}`)?.scrollIntoView({ block: 'center' });
  }, [marked]);

  // Gelesen ist der Kanal, sobald sein Ende auf einem sichtbaren Bildschirm steht.
  const readUp = useRef<string>(undefined);
  useEffect(() => {
    if (!signedIn || parent || chat.newer) return;
    const read = () => {
      // Auch ein leerer Kanal ist gelesen, sonst zählte das Neue danach nicht.
      const upTo = last ?? 'leer';
      if (readUp.current === upTo || document.visibilityState !== 'visible') return;
      readUp.current = upTo;
      api('PUT', `/chats/${forum.id}/read`).then(
        () => announce({ type: 'read' }),
        () => (readUp.current = undefined),
      );
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [last, signedIn, parent, chat.newer, forum.id]);

  async function send(draft: Draft) {
    const made = await api<ChatMessage>('POST', `/chats/${forum.id}/messages`, {
      ...draft,
      parent_id: parent?.id,
    });
    onNamed();
    if (made.status !== 'visible') say(f.waits);
    // Wer weiter oben liest, springt mit der eigenen Nachricht ans Ende.
    if (chat.newer) return location.assign(base);
    keep.current = 0;
    chat.add(made);
  }
  const react = (message: ChatMessage, emoji: string) =>
    run(`react-${message.id}`, async () => {
      const on = !message.reactions.some((r) => r.emoji === emoji && r.mine);
      chat.change(
        message.id,
        await api<ChatMessage>('PUT', `/chats/${forum.id}/messages/${message.id}/reactions`, { emoji, on }),
      );
    });
  const decide = async (message: ChatMessage, action: 'approve' | 'remove', reason?: string) => {
    await api('POST', `/creators/${handle}/moderation/decisions`, {
      action,
      comment_ids: [message.id],
      reason,
    });
    await chat.refresh(message.id);
    say(f.done);
  };
  const remove = (message: ChatMessage) =>
    run('delete', async () => {
      await api('DELETE', `/forum-comments/${message.id}`);
      await chat.refresh(message.id);
      say(c.deleted);
      box.current?.focus();
    });

  const more = (message: ChatMessage, name: string) => {
    const { mine, author, status } = message;
    const visible = status === 'visible';
    const button = (icon: React.ComponentProps<typeof Icon>['name'], label: string, act: () => void) => (
      <button type="button" key={label} onClick={act}>
        <Icon name={icon} size={18} />
        {label}
      </button>
    );
    const list = [
      mine &&
        forum.can_comment &&
        message.blocks.length > 0 &&
        button('edit', t.comments.edit, () => setEditing(message.id)),
      visible && button('link', c.copyLink, () => void copyLink(message.id)),
      moderator &&
        !visible &&
        button('ok', f.approve, () => void run('approve', () => decide(message, 'approve'))),
      moderator &&
        !mine &&
        status !== 'removed' &&
        button('trash', f.remove, () => setAsk({ kind: 'remove', message })),
      moderator &&
        !mine &&
        author?.role === 'member' &&
        button('shield', f.moderation.restrict, () => setAsk({ kind: 'ban', message })),
      moderator &&
        hasMemberFlairs(forum) &&
        button('community', f.memberFlair, () => setAsk({ kind: 'flair', message })),
      signedIn &&
        !mine &&
        visible &&
        button('info', t.report.link, () => setAsk({ kind: 'report', message })),
      mine && button('trash', t.comments.remove, () => void remove(message)),
    ].filter(Boolean);
    return (
      <Menu className="icon-btn" label={c.more(name)} button={<Icon name="dots" size={18} />}>
        {list}
      </Menu>
    );
  };

  const entry = (message: ChatMessage, i: number) => {
    const { author, status } = message;
    const before = items[i - 1];
    const { day, time } = toLocal(message.created_at, zone);
    const newDay = !before || toLocal(before.created_at, zone).day !== day;
    const joined =
      !newDay &&
      author !== null &&
      before.author?.user_id === author.user_id &&
      Date.parse(message.created_at) - Date.parse(before.created_at) < GROUP_MS;
    const name = author?.name || t.comments.unnamed;
    const canReact = signedIn && forum.can_comment && status === 'visible';
    const classes = [
      'chat-entry',
      joined && 'joined',
      message.mine && 'mine',
      status !== 'visible' && 'concealed',
      message.id === marked && 'marked',
    ];
    return (
      <Fragment key={message.id}>
        {newDay && <li className="talk-day">{dayName(day, locale)}</li>}
        <li id={`nachricht-${message.id}`} className={classes.filter(Boolean).join(' ')}>
          <article aria-label={author ? c.by(name, time) : undefined}>
            {joined ? (
              <time className="chat-time" dateTime={message.created_at}>
                {time}
              </time>
            ) : (
              <header>
                {author ? (
                  <MemberName author={author} handle={handle} signedIn={signedIn} />
                ) : (
                  <span className="sub">{c.gone[status]}</span>
                )}
                <small>
                  <time dateTime={message.created_at}>{time}</time>
                </small>
              </header>
            )}
            {status !== 'visible' && author && (
              <p className="sub">
                {c.gone[status]}
                {message.status_reason && `: ${message.status_reason}`}
              </p>
            )}
            {editing === message.id ? (
              <ChatComposer
                label={t.comments.edit}
                action={t.comments.save}
                forumId={forum.id}
                initial={message.blocks}
                images={false}
                autoFocus
                onSend={async ({ blocks }) => {
                  const next = await api<{ status: string }>('PATCH', `/forum-comments/${message.id}`, {
                    blocks,
                  });
                  await chat.refresh(message.id);
                  setEditing(null);
                  if (next.status === 'pending') say(f.waits);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <RichText blocks={message.blocks} />
            )}
            {message.edited && <small className="sub">{t.comments.edited}</small>}
            {message.media.length > 0 && (
              <div className="chat-images">
                {message.media.map((media) => (
                  <a key={media.id} href={mediaPath(media.id)} target="_blank" rel="noopener">
                    <img
                      src={mediaPath(media.id, message.media.length > 1 ? 'thumbnail' : 'display')}
                      alt={media.alt_text ?? c.imageBy(name)}
                      width={media.width ?? undefined}
                      height={media.height ?? undefined}
                      loading="lazy"
                    />
                  </a>
                ))}
              </div>
            )}
            {message.reactions.length > 0 && (
              <div className="chat-reactions">
                {message.reactions.map(({ emoji, count, mine }) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={mine}
                    aria-disabled={!canReact}
                    aria-label={c.reaction(emoji, count)}
                    onClick={() => canReact && void react(message, emoji)}
                  >
                    {emoji} <b>{count}</b>
                  </button>
                ))}
              </div>
            )}
            {onReply && message.reply_count > 0 && (
              <button
                type="button"
                className="chat-replies"
                aria-label={`${f.answers(message.reply_count)}: ${name}`}
                onClick={() => onReply(message)}
              >
                <Icon name="chat" size={16} />
                {f.answers(message.reply_count)}
              </button>
            )}
          </article>
          {author && editing !== message.id && (
            <div className="chat-tools">
              {canReact && (
                <Menu className="icon-btn" label={c.react(name)} button={<Icon name="smile" size={18} />}>
                  {CHAT_REACTIONS.map((emoji) => (
                    <button key={emoji} type="button" onClick={() => void react(message, emoji)}>
                      {emoji}
                    </button>
                  ))}
                </Menu>
              )}
              {onReply && status === 'visible' && forum.can_comment && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.comments.replyTo(name)}
                  title={t.comments.reply}
                  onClick={() => onReply(message)}
                >
                  <Icon name="chat" size={18} />
                </button>
              )}
              {(signedIn || status === 'visible') && more(message, name)}
            </div>
          )}
        </li>
      </Fragment>
    );
  };

  const join = !signedIn && signIn && (
    <a href={signIn} className="chat-join">
      {c.join}
      <Icon name="forth" size={17} />
    </a>
  );
  const person = ask?.message.author;
  const wrote = (flair: CommunityAuthor['flair']) =>
    items.forEach((item) => {
      if (item.author && item.author.user_id === person?.user_id)
        chat.change(item.id, { author: { ...item.author, flair } });
    });
  return (
    <>
      <div
        className="talk-body chat-body"
        ref={box}
        tabIndex={0}
        role="region"
        aria-label={parent ? c.conversation : c.messages(forum.name)}
        onScroll={measure}
      >
        {chat.more && (
          <button
            type="button"
            className="btn small"
            aria-disabled={pending !== null}
            onClick={() =>
              run('older', () =>
                chat.older(() => {
                  const { current } = box;
                  if (current) keep.current = current.scrollHeight - current.scrollTop;
                }),
              )
            }
          >
            {c.older}
          </button>
        )}
        {!items.length && (
          <div className="chat-none">
            {parent ? (
              <p>{c.noReplies}</p>
            ) : (
              <>
                <ChatWelcome />
                <h2>{c.welcome}</h2>
                <p>{c.empty}</p>
                {join}
              </>
            )}
          </div>
        )}
        <div role="log" className="chat-log" aria-label={parent ? c.conversation : c.messages(forum.name)}>
          <ol>{items.map(entry)}</ol>
        </div>
        {chat.newer && (
          <div className="actions start">
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              onClick={() => run('newer', () => chat.newerOnes())}
            >
              {c.newer}
            </button>
            <a className="btn small" href={base}>
              {c.newest}
            </a>
          </div>
        )}
      </div>
      <p className="err talk-err" role="alert">
        {error}
      </p>
      {!signedIn ? (
        (parent || items.length > 0) && join && <div className="chat-closed">{join}</div>
      ) : forum.can_comment ? (
        <ChatComposer
          label={parent ? f.reply : c.write(forum.name)}
          forumId={forum.id}
          needsName={needsName}
          autoFocus={Boolean(parent)}
          onSend={send}
        />
      ) : (
        <p className="sub chat-closed">{viewer.ban ? f.ban[viewer.ban.kind] : f.gate.comment}</p>
      )}
      {ask?.kind === 'report' && (
        <ReportEntry
          target={{ comment_id: ask.message.id }}
          illegal={`${report}&kommentar=${ask.message.id}`}
          onDone={() => say(f.report.done)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'remove' && (
        <ReasonDialog
          title={f.removeTitle}
          text={f.removeText}
          action={f.remove}
          danger
          required
          onSend={(reason) => decide(ask.message, 'remove', reason)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'ban' && person && (
        <BanDialog handle={handle} person={person} onDone={() => say(f.done)} onClose={() => setAsk(null)} />
      )}
      {ask?.kind === 'flair' && person && (
        <FlairDialog
          forum={forum}
          person={person}
          onDone={(flair) => {
            wrote(flair);
            say(f.done);
          }}
          onClose={() => setAsk(null)}
        />
      )}
    </>
  );
}
