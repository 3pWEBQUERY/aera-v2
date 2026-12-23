'use client';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import { formatPrice } from '@/lib/money';
import { drafts } from '@/lib/drafts';
import { inboxPath, type Side } from '@/lib/inbox';
import { announce, useRealtime } from '@/lib/realtime';
import type { Conversation, Message, Page } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Face, useDay, useOther } from './inbox';

/** Näher beieinander tragen Nachrichten derselben Person nur eine Uhrzeit. */
const GROUP_MS = 5 * 60 * 1000;
/** So nah am Ende gilt als «liest mit»: Neues rückt nach. */
const NEAR_END = 80;

/** Fügt den neuen Stand oben in die geladenen Nachrichten ein. Liegt eine Lücke dazwischen, zählt nur der neue. */
function merge(old: Page<Message>, fresh: Page<Message>): Page<Message> {
  const known = new Set(fresh.items.map((m) => m.id));
  const rest = old.items.filter((m) => !known.has(m.id));
  if (fresh.next_cursor && rest.length === old.items.length) return fresh;
  return {
    items: [...fresh.items, ...rest],
    next_cursor: rest.length ? old.next_cursor : fresh.next_cursor,
  };
}

/** Verlauf eines Gesprächs mit Textfeld. Die Seite setzt `key` auf das Gespräch. */
export function Thread({
  side,
  conversation,
  initial,
  zone,
  actions,
  closed,
  tools,
  pay,
  round = 0,
}: {
  side: Side;
  conversation: Conversation;
  /** Neuste Nachrichten, die neuste zuerst. */
  initial: Page<Message>;
  zone: string;
  /** Menü oben rechts. */
  actions?: React.ReactNode;
  /** Steht anstelle des Textfelds, wenn hier niemand schreiben kann. */
  closed?: React.ReactNode;
  tools?: (insert: (text: string) => void) => React.ReactNode;
  /** Führt zur Kasse, statt die Nachricht gleich zu senden. */
  pay?: (body: string) => void;
  /** Jede neue Zahl leert das Textfeld. */
  round?: number;
}) {
  const t = useMessages().inbox;
  const locale = useLocale();
  const { name, image } = useOther(side)(conversation);
  const [page, setPage] = useState(initial);
  const dayOf = useDay(zone);
  const filter = useSearchParams().get('filter');
  const box = useRef<HTMLDivElement>(null);
  /** Abstand zum Ende, der beim nächsten Zeichnen gilt. */
  const keep = useRef(0);
  const { run, pending, error } = useAction();
  const fromMe = (message: Message) => message.from_creator === (side === 'creator');
  const newest = page.items.find((m) => !fromMe(m))?.id;
  const path = `/conversations/${conversation.id}`;

  const seen = useRef(conversation.unread ? undefined : newest);
  const markRead = useCallback(() => {
    if (!newest || seen.current === newest || document.visibilityState !== 'visible') return;
    seen.current = newest;
    api('POST', `${path}/read`).then(
      () => announce({ type: 'read' }),
      () => (seen.current = undefined),
    );
  }, [newest, path]);
  useEffect(markRead, [markRead]);

  const add = (fresh: Page<Message>) => {
    const { current } = box;
    const end = current ? current.scrollHeight - current.scrollTop - current.clientHeight : 0;
    keep.current = end < NEAR_END ? 0 : -1;
    setPage((old) => merge(old, fresh));
  };
  useRealtime((event) => {
    if (event.type === 'read') return;
    if (event.type === 'message' && event.conversation_id !== conversation.id) return;
    api<Page<Message>>('GET', `${path}/messages`).then(add, () => {});
    markRead();
  });
  useLayoutEffect(() => {
    const { current } = box;
    if (current && keep.current >= 0) current.scrollTop = current.scrollHeight - keep.current;
    keep.current = -1;
  }, [page]);

  const older = () =>
    run('older', async () => {
      const next = await api<Page<Message>>('GET', `${path}/messages?cursor=${page.next_cursor}`);
      keep.current = box.current ? box.current.scrollHeight - box.current.scrollTop : 0;
      setPage((old) => ({ items: [...old.items, ...next.items], next_cursor: next.next_cursor }));
    });
  const send = async (body: string) => {
    let sent = false;
    await run('send', async () => {
      const message = await api<Message>('POST', `${path}/messages`, { body });
      sent = true;
      keep.current = 0;
      setPage((old) => merge(old, { items: [message], next_cursor: null }));
    });
    return sent;
  };

  const items = [...page.items].reverse();
  return (
    <>
      <header className="talk-head">
        <Link
          className="icon-btn talk-back"
          href={inboxPath[side] + (filter ? `?filter=${filter}` : '')}
          aria-label={t.back}
        >
          <Icon name="back" />
        </Link>
        <Face name={name} image={image} />
        <h2>{name}</h2>
        {actions}
      </header>
      <div className="talk-body" ref={box} tabIndex={0} role="region" aria-label={t.messages(name)}>
        {page.next_cursor && (
          <button
            type="button"
            className="btn small"
            aria-disabled={pending === 'older'}
            onClick={() => void older()}
          >
            {t.older}
          </button>
        )}
        <div role="log" className="talk-log">
          <ol>
            {items.map((message, i) => {
              const before = items[i - 1];
              const after = items[i + 1];
              const { day, time } = toLocal(message.created_at, zone);
              const newDay = !before || toLocal(before.created_at, zone).day !== day;
              const last =
                !after ||
                after.from_creator !== message.from_creator ||
                Date.parse(after.created_at) - Date.parse(message.created_at) > GROUP_MS ||
                toLocal(after.created_at, zone).day !== day;
              return (
                <Fragment key={message.id}>
                  {newDay && (
                    <li className="talk-day" suppressHydrationWarning>
                      {dayOf(message.created_at)}
                    </li>
                  )}
                  <li className={`${fromMe(message) ? 'bubble mine' : 'bubble'}${last ? ' last' : ''}`}>
                    <span className="vh">{fromMe(message) ? t.fromYou : t.from(name)} </span>
                    <p>{message.body}</p>
                    {message.paid && (
                      <small className={`paid ${message.paid.status}`} suppressHydrationWarning>
                        {t.paid[message.paid.status](
                          formatPrice(message.paid.amount.amount_minor, message.paid.amount.currency),
                          postTime(message.paid.reply_due_at, zone, locale),
                        )}
                      </small>
                    )}
                    {last && <time dateTime={message.created_at}>{time}</time>}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </div>
      </div>
      {closed || (
        <Composer
          key={round}
          id={conversation.id}
          busy={pending === 'send'}
          error={error}
          send={send}
          pay={pay}
          tools={tools}
        />
      )}
    </>
  );
}

function Composer({
  id,
  busy,
  error,
  send,
  pay,
  tools,
}: {
  id: string;
  busy: boolean;
  error: string;
  send: (body: string) => Promise<boolean>;
  pay?: (body: string) => void;
  tools?: (insert: (text: string) => void) => React.ReactNode;
}) {
  const t = useMessages().inbox;
  const [text, setText] = useState(() => drafts.get(id));
  useEffect(() => setText(drafts.restore(id)), [id]);
  const field = useRef<HTMLTextAreaElement>(null);
  const write = (value: string) => {
    drafts.set(id, value);
    setText(value);
  };
  const submit = async () => {
    const body = text.trim();
    if (body && pay) return pay(body);
    if (body && !busy && (await send(body))) {
      // Was während des Sendens dazukam, bleibt stehen.
      const now = drafts.get(id);
      write(now.startsWith(text) ? now.slice(text.length) : now);
    }
    field.current?.focus();
  };
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {tools?.((value) => {
        write(text.trim() ? `${text.trimEnd()}\n${value}` : value);
        field.current?.focus();
      })}
      <div className="composer-row">
        <textarea
          ref={field}
          aria-label={t.write}
          placeholder={t.writeHint}
          rows={1}
          maxLength={MESSAGE_MAX}
          value={text}
          onChange={({ target }) => write(target.value)}
          onKeyDown={(event) => {
            // Am Computer schickt die Eingabetaste ab. Auf dem Handy macht sie eine neue Zeile.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            if (!matchMedia('(hover: hover)').matches) return;
            event.preventDefault();
            void submit();
          }}
        />
        <button className="btn primary" aria-disabled={busy || !text.trim()}>
          {pay ? t.toPayment : t.send}
        </button>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
    </form>
  );
}
