'use client';
import { useDirectSecurity } from './direct-security';
import { SecureWriter, SecureFile } from './secure-files';
import type { SecretFile } from '@aera/core/group-seal';
import type { Money } from '@/lib/types';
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
import { Attachments, nothingAttached, useAttach, type Attached, type AttachOptions } from './attachments';
import { EmojiPicker, MessageReactions } from './emoji';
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
  note,
  closed,
  tools,
  pay,
  attach,
  round = 0,
}: {
  side: Side;
  conversation: Conversation;
  /** Neuste Nachrichten, die neuste zuerst. */
  initial: Page<Message>;
  zone: string;
  /** Steht unter dem Namen. */
  note?: string;
  /** Oben rechts. */
  actions?: React.ReactNode;
  /** Steht anstelle des Textfelds, wenn hier niemand schreiben kann. */
  closed?: React.ReactNode;
  tools?: (insert: (text: string) => void) => React.ReactNode;
  /** Führt zur Kasse, statt die Nachricht gleich zu senden. */
  pay?: (seal: string, body: string) => void;
  /** `wait` gilt nur, bis der Creator zum ersten Mal schreibt. */
  attach: AttachOptions;
  /** Jede neue Zahl leert das Textfeld. */
  round?: number;
}) {
  const t = useMessages().inbox;
  const locale = useLocale();
  const { name, image } = useOther(side)(conversation);
  const [page, setPage] = useState(initial);
  const [{ seen_at: seenAt, next_reply_due_at: dueAt }, setLive] = useState(conversation);
  const dayOf = useDay(zone);
  const filter = useSearchParams().get('filter');
  const box = useRef<HTMLDivElement>(null);
  /** Abstand zum Ende, der beim nächsten Zeichnen gilt. */
  const keep = useRef(0);
  const { run, pending, error } = useAction();
  const fromMe = (message: Message) => message.from_creator === (side === 'creator');
  const security = useDirectSecurity('conversation_id=' + conversation.id, page.items);
  const received = security.items.find((m) => !fromMe(m));
  const newest = received?.locked ? undefined : received?.id;
  const path = `/conversations/${conversation.id}`;
  const { blocked } = conversation;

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
    if ('conversation_id' in event && event.conversation_id !== conversation.id) return;
    api<Conversation>('GET', path).then(setLive, () => {});
    if (event.type === 'seen') return;
    void security.refresh();
    // So viele wie geladen, damit auch Reaktionen auf ältere Nachrichten erscheinen.
    const limit = Math.min(100, Math.max(25, page.items.length));
    api<Page<Message>>('GET', `${path}/messages?limit=${limit}`).then(add, () => {});
    markRead();
  });
  useLayoutEffect(() => {
    const { current } = box;
    if (current && keep.current >= 0) current.scrollTop = current.scrollHeight - keep.current;
    if (security.decoded) keep.current = -1;
  }, [page, security.decoded]);

  const older = () =>
    run('older', async () => {
      const next = await api<Page<Message>>('GET', `${path}/messages?cursor=${page.next_cursor}`);
      keep.current = box.current ? box.current.scrollHeight - box.current.scrollTop : 0;
      setPage((old) => ({ items: [...old.items, ...next.items], next_cursor: next.next_cursor }));
    });
  const send = async (body: string, files: SecretFile[], price?: Money) => {
    let sent = false;
    await run('send', async () => {
      const payload = await security.protect(body, files, price);
      const message = await api<Message>('POST', `${path}/messages`, payload).catch(async (err) => {
        await security.refresh();
        throw err;
      });
      sent = true;
      keep.current = 0;
      setPage((old) => merge(old, { items: [message], next_cursor: null }));
    });
    return sent;
  };

  const discard = (message: Message) =>
    run('discard', async () => {
      await api('DELETE', `${path}/messages/${message.id}`);
      setPage((old) => ({ ...old, items: old.items.filter((m) => m.id !== message.id) }));
    });

  const react = (message: Message, emoji: string | null) =>
    run('react', async () => {
      const seal = await security.react(message.id, emoji);
      try {
        await api('PUT', path + '/messages/' + message.id + '/reaction', { seal });
      } catch (err) {
        await security.refresh();
        throw err;
      }
      add(
        await api<Page<Message>>(
          'GET',
          path + '/messages?limit=' + Math.min(100, Math.max(25, page.items.length)),
        ),
      );
    });

  const items = [...security.items].reverse();
  const lastMine = page.items.find((m) => fromMe(m) && m.status === 'sent')?.id;
  // Ob schon früher eine Antwort kam, steht in `attach.wait`; hier zählt nur, was seither dazukam.
  const answered = page.items.some(
    (m) => m.from_creator && !m.automatic && !initial.items.some(({ id }) => id === m.id),
  );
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
        <div className="talk-who">
          <h2>{name}</h2>
          {note && <small>{note}</small>}
        </div>
        {security.button}
        {actions}
      </header>
      {security.modal}
      {security.notice}
      {side === 'creator' && dueAt && (
        <p className="talk-due" suppressHydrationWarning>
          {t.dueNote(postTime(dueAt, zone, locale))}
        </p>
      )}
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
                    {message.locked && <small>{t.groups.locked}</small>}
                    {message.body && <p>{message.body}</p>}
                    {message.privateFiles?.map((file) => (
                      <SecureFile key={file.id} group={'dm:' + conversation.id} file={file} />
                    ))}
                    {!message.locked && (
                      <Attachments
                        message={message}
                        mine={fromMe(message)}
                        artist={conversation.creator.name}
                      />
                    )}
                    <small className="when">
                      {message.seal ? (
                        <span role="img" aria-label={t.groups.encrypted} title={t.groups.encrypted}>
                          <Icon name="lock" size={12} />
                        </span>
                      ) : (
                        t.direct.plain
                      )}
                    </small>
                    {message.paid && (
                      <small className={`paid ${message.paid.status}`} suppressHydrationWarning>
                        {t.paid[message.paid.status](
                          formatPrice(message.paid.amount.amount_minor, message.paid.amount.currency),
                          postTime(message.paid.reply_due_at, zone, locale),
                        )}
                      </small>
                    )}
                    {message.sent_by && <small className="sent-by">{message.sent_by}</small>}
                    <MessageReactions
                      message={message}
                      side={side}
                      other={name}
                      onReact={
                        blocked || message.locked || !security.ready || message.status !== 'sent'
                          ? undefined
                          : (emoji) => void react(message, emoji)
                      }
                      report={
                        fromMe(message) || message.status !== 'sent'
                          ? undefined
                          : `/melden?gespraech=${conversation.id}&nachricht=${message.id}`
                      }
                    />
                    {message.status !== 'sent' && (
                      <div className="preparing">
                        <small role="status">
                          {message.status === 'preparing'
                            ? t.videoPreparing
                            : message.attachments.some((a) => a.media?.status === 'blocked')
                              ? t.fileBlocked
                              : t.videoFailed}
                        </small>
                        <button
                          type="button"
                          className="btn small"
                          aria-disabled={pending === 'discard'}
                          onClick={() => void discard(message)}
                        >
                          {t.discard}
                        </button>
                      </div>
                    )}
                    {last && message.status === 'sent' && (
                      <small className="when">
                        {message.broadcast && `${t.broadcast} · `}
                        <time dateTime={message.created_at}>{time}</time>
                        {message.automatic && fromMe(message) && ` · ${t.automatic}`}
                        {message.id === lastMine &&
                          ` · ${seenAt && seenAt >= message.created_at ? t.seen : t.sent}`}
                      </small>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </div>
      </div>
      {closed ||
        (security.ready && (
          <SecureWriter
            group={'dm:' + conversation.id}
            key={round}
            id={conversation.id}
            busy={pending === 'send' || pending === 'pay'}
            error={error}
            send={send}
            pay={
              pay
                ? (body) =>
                    void run('pay', async () =>
                      pay((await security.protect(body, [], undefined, true)).seal, body),
                    )
                : undefined
            }
            tools={tools}
            attach={answered ? { ...attach, wait: undefined } : attach}
          />
        ))}
      {closed && error && (
        <p className="err talk-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

interface ComposerProps {
  id: string;
  busy: boolean;
  error: string;
  send: (body: object) => Promise<boolean>;
  pay?: (body: string) => void;
  tools?: (insert: (text: string) => void) => React.ReactNode;
}

/** Gewählte Anhänge je Gespräch, wie die angefangenen Texte in `drafts`. */
const waiting = new Map<string, Attached>();

export function Writer({ attach, ...props }: ComposerProps & { attach: AttachOptions }) {
  const { id, send, pay } = props;
  const [value, setValue] = useState(() => waiting.get(id) ?? nothingAttached);
  const files = useAttach(
    value,
    (update) => {
      // Ein Hochladen kann enden, wenn schon ein anderes Gespräch offen ist.
      const next = update(waiting.get(id) ?? nothingAttached);
      waiting.set(id, next);
      setValue(next);
    },
    attach,
  );
  return (
    <Composer
      {...props}
      // Bezahlte Nachrichten gehen ohne Anhang an die Kasse.
      files={pay ? undefined : { ...files, some: value.files.length > 0 }}
      send={async (body) => {
        const price = files.check();
        if (price === undefined) return false;
        const sent = await send({
          ...body,
          ...(value.files.length > 0 && { media_ids: value.files.map((file) => file.id) }),
          ...(price && { unlock_price: price }),
        });
        if (sent) {
          waiting.delete(id);
          setValue(nothingAttached);
        }
        return sent;
      }}
    />
  );
}

export function Composer({
  id,
  busy,
  error,
  send,
  pay,
  tools,
  files,
}: ComposerProps & {
  files?: { busy: boolean; some: boolean; list: React.ReactNode; row: React.ReactNode };
}) {
  const t = useMessages().inbox;
  const [text, setText] = useState(() => drafts.get(id));
  useEffect(() => setText(drafts.restore(id)), [id]);
  const field = useRef<HTMLTextAreaElement>(null);
  const write = (value: string) => {
    drafts.set(id, value);
    setText(value);
  };
  /** Setzt ein Emoji dort ein, wo die Schreibmarke steht. */
  const insert = (emoji: string) => {
    const { selectionStart: start, selectionEnd: end } = field.current!;
    const next = text.slice(0, start) + emoji + text.slice(end);
    if (next.length > MESSAGE_MAX) return;
    write(next);
    requestAnimationFrame(() => field.current?.setSelectionRange(start + emoji.length, start + emoji.length));
  };
  const body = text.trim();
  const off = busy || files?.busy || !(body || files?.some);
  const submit = async () => {
    if (off) return field.current?.focus();
    if (body && pay) return pay(body);
    if (!(await send(body ? { body } : {}))) return;
    // Was während des Sendens dazukam, bleibt stehen.
    const now = drafts.get(id);
    write(now.startsWith(text) ? now.slice(text.length) : now);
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
      {files?.list}
      <div className="composer-row">
        {files?.row}
        <EmojiPicker onPick={insert} />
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
        <button className="btn primary" aria-disabled={off}>
          {pay ? t.toPayment : t.send}
        </button>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
    </form>
  );
}
