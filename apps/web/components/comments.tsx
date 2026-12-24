'use client';
import { COMMENT_MAX, REACTIONS } from '@aera/core/page';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { Comment, CommentPage, ReactionCount } from '@/lib/types';
import { Menu } from './area/menu';
import { Badges } from './badges';
import { initials } from './creator-page';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

/** Reaktionen auf einen Beitrag oder Kommentar. Ohne Anmeldung führt jede zur Anmeldung. */
export function Reactions({
  path,
  initial,
  choices = REACTIONS,
  signIn,
}: {
  path: `/posts/${string}` | `/comments/${string}`;
  initial: ReactionCount[];
  choices?: readonly string[];
  /** Adresse der Anmeldung, falls niemand angemeldet ist. */
  signIn: string | null;
}) {
  const t = useMessages().comments;
  const [counts, setCounts] = useState(initial);
  const { run, error } = useAction();
  const shown = REACTIONS.filter((emoji) => choices.includes(emoji) || counts.some((c) => c.emoji === emoji));
  const toggle = (emoji: string) =>
    run(emoji, async () => {
      const mine = counts.find((c) => c.emoji === emoji)?.mine ?? false;
      const before = counts;
      const count = (counts.find((c) => c.emoji === emoji)?.count ?? 0) + (mine ? -1 : 1);
      setCounts([
        ...counts.filter((c) => c.emoji !== emoji),
        ...(count > 0 ? [{ emoji, count, mine: !mine }] : []),
      ]);
      try {
        await (mine
          ? api('DELETE', `${path}/reaction?emoji=${encodeURIComponent(emoji)}`)
          : api('PUT', `${path}/reaction`, { emoji }));
      } catch (err) {
        setCounts(before);
        throw err;
      }
    });
  return (
    <div className="reactions" role="group" aria-label={t.reactions}>
      {shown.map((emoji) => {
        const { count = 0, mine = false } = counts.find((c) => c.emoji === emoji) ?? {};
        const content = (
          <>
            <span aria-hidden="true">{emoji}</span>
            <span className="vh">{t.emoji[emoji]}</span>
            {count > 0 && <b>{count}</b>}
          </>
        );
        return signIn ? (
          <a key={emoji} href={signIn}>
            {content}
          </a>
        ) : (
          <button key={emoji} type="button" aria-pressed={mine} onClick={() => toggle(emoji)}>
            {content}
          </button>
        );
      })}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

/** Eingabe für einen neuen Kommentar, eine Antwort oder eine Änderung. */
export function Composer({
  label,
  action,
  initial = '',
  needsName = false,
  autoFocus = false,
  onSend,
  onCancel,
}: {
  label: string;
  action: string;
  initial?: string;
  needsName?: boolean;
  autoFocus?: boolean;
  onSend: (body: string, name?: string) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const t = useMessages();
  const id = useId();
  const [text, setText] = useState(initial);
  const [name, setName] = useState('');
  const [missing, setMissing] = useState<'text' | 'name' | null>(null);
  const { run, pending, error } = useAction();
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        const gap = !text.trim() ? 'text' : needsName && !name.trim() ? 'name' : null;
        setMissing(gap);
        if (gap) return (gap === 'text' ? field : nameField).current?.focus();
        void run('send', async () => {
          await onSend(text.trim(), needsName ? name.trim() : undefined);
          setText('');
        });
      }}
    >
      <label className="vh" htmlFor={id}>
        {label}
      </label>
      <textarea
        ref={field}
        id={id}
        rows={initial ? 3 : 2}
        maxLength={COMMENT_MAX}
        placeholder={label}
        value={text}
        autoFocus={autoFocus}
        aria-invalid={missing === 'text'}
        aria-describedby={`${id}-fehler`}
        onChange={({ target }) => setText(target.value)}
      />
      {needsName && (
        <div className="field">
          <label htmlFor={`${id}-name`}>{t.comments.name}</label>
          <input
            ref={nameField}
            id={`${id}-name`}
            autoComplete="nickname"
            maxLength={80}
            value={name}
            aria-invalid={missing === 'name'}
            aria-describedby={`${id}-hinweis ${id}-fehler`}
            onChange={({ target }) => setName(target.value)}
          />
          <small id={`${id}-hinweis`}>{t.comments.nameHint}</small>
        </div>
      )}
      <p className="err" role="alert" id={`${id}-fehler`}>
        {missing === 'text' ? t.comments.missing : missing === 'name' ? t.comments.nameMissing : error}
      </p>
      <div className="actions">
        {onCancel && (
          <button type="button" className="btn small quiet" onClick={onCancel}>
            {t.comments.cancel}
          </button>
        )}
        <button className="bbtn" aria-disabled={pending !== null}>
          {action}
        </button>
      </div>
    </form>
  );
}

/** Kommentare unter einem Beitrag (I-7). Antworten stehen eingerückt unter ihrem Kommentar. */
export function Comments({
  postId,
  first,
  total,
  signIn,
  report,
}: {
  postId: string;
  first: CommentPage;
  /** Zahl aller Kommentare samt Antworten. */
  total: number;
  signIn: string | null;
  /** Meldeformular zum Beitrag; der Kommentar kommt als Angabe dazu. */
  report?: string;
}) {
  const {
    comments: t,
    report: { link },
    rules,
  } = useMessages();
  const locale = useLocale();
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [count, setCount] = useState(total);
  const [needsName, setNeedsName] = useState(first.viewer.needs_name);
  const [replying, setReplying] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const { run, pending, error } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const { role, may_write } = first.viewer;
  const visitor = role === 'visitor';
  const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  /** Zahl der sichtbaren Kommentare eines Gesprächs, so wie die API sie zählt. */
  const weight = (list: Comment[], comment: Comment) =>
    comment.hidden || list.find((c) => c.id === comment.parent_id)?.hidden
      ? 0
      : 1 + list.filter((c) => c.parent_id === comment.id && !c.hidden).length;

  async function send(body: string, parent_id?: string, author_name?: string) {
    const made = await api<Comment>('POST', `/posts/${postId}/comments`, { body, parent_id, author_name });
    setItems((list) => {
      if (!made.parent_id) {
        const at = list.findLastIndex((c) => c.pinned);
        const end = at < 0 ? 0 : at + 1 + list.filter((c) => c.parent_id === list[at]!.id).length;
        return list.toSpliced(end, 0, made);
      }
      const last = list.findLastIndex((c) => c.id === made.parent_id || c.parent_id === made.parent_id);
      return list.toSpliced(last + 1, 0, made);
    });
    setCount((n) => n + 1);
    setNeedsName(false);
    setReplying(null);
    setSaid(t.sent);
  }
  async function change(comment: Comment, data: { body?: string; pinned?: boolean; hidden?: boolean }) {
    const next = await api<Comment>('PATCH', `/comments/${comment.id}`, data);
    const list = items.map((c) =>
      c.id === next.id ? next : data.pinned && c.pinned ? { ...c, pinned: false } : c,
    );
    // Angepinntes steht samt seinen Antworten zuoberst.
    const above = (c: Comment) => data.pinned && (c.id === next.id || c.parent_id === next.id);
    setItems([...list.filter(above), ...list.filter((c) => !above(c))]);
    setCount((n) => n - weight(items, comment) + weight(list, next));
    setEditing(null);
  }
  const remove = (comment: Comment) =>
    run('remove', async () => {
      await api('DELETE', `/comments/${comment.id}`);
      setCount((n) => n - weight(items, comment));
      setItems((list) => list.filter((c) => c.id !== comment.id && c.parent_id !== comment.id));
      setSaid(t.removed);
      heading.current?.focus();
    });

  const entry = (comment: Comment) => {
    const { author } = comment;
    const name = author.name || t.unnamed;
    return (
      <div className={comment.hidden ? 'comment concealed' : 'comment'}>
        <span className="face" aria-hidden="true">
          {author.avatar ? <img src={imagePath(author.avatar)} alt="" /> : initials(name)}
        </span>
        <div>
          <p className="comment-head">
            <strong>{name}</strong>
            {author.is_creator && <span className="tag">{t.creator}</span>}
            <Badges list={author.loyalty.slice(0, 1)} />
            <small>
              <time dateTime={comment.created_at}>{date.format(new Date(comment.created_at))}</time>
              {comment.edited && ` · ${t.edited}`}
            </small>
          </p>
          {comment.pinned && (
            <small className="comment-note">
              <Icon name="pin" size={14} /> {t.pinned}
            </small>
          )}
          {comment.hidden && <small className="comment-note">{t.hidden}</small>}
          {editing === comment.id ? (
            <Composer
              label={t.edit}
              action={t.save}
              initial={comment.body}
              autoFocus
              onSend={(body) => change(comment, { body })}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <p className="comment-text">{comment.body}</p>
          )}
          <div className="comment-tools">
            <Reactions
              path={`/comments/${comment.id}`}
              initial={comment.reactions}
              choices={REACTIONS.slice(0, 1)}
              signIn={visitor ? signIn : null}
            />
            {!visitor && may_write && !comment.hidden && (
              <button
                type="button"
                className="btn small quiet"
                aria-label={t.replyTo(name)}
                onClick={() => setReplying(comment.id)}
              >
                {t.reply}
              </button>
            )}
            {report && !comment.mine && role !== 'creator' && (
              <a className="btn small quiet" href={`${report}&kommentar=${comment.id}`} rel="nofollow">
                {link}
                <span className="vh">: {name}</span>
              </a>
            )}
            {(comment.mine || role === 'creator') && (
              <Menu className="icon-btn" label={t.more(name)} button={<Icon name="dots" size={18} />}>
                {comment.mine && (
                  <button type="button" onClick={() => setEditing(comment.id)}>
                    <Icon name="edit" size={18} />
                    {t.edit}
                  </button>
                )}
                {role === 'creator' && !comment.parent_id && !comment.hidden && (
                  <button
                    type="button"
                    onClick={() => run('pin', () => change(comment, { pinned: !comment.pinned }))}
                  >
                    <Icon name="pin" size={18} />
                    {comment.pinned ? t.unpin : t.pin}
                  </button>
                )}
                {role === 'creator' && !comment.mine && (
                  <button
                    type="button"
                    onClick={() => run('hide', () => change(comment, { hidden: !comment.hidden }))}
                  >
                    <Icon name="eye" size={18} />
                    {comment.hidden ? t.show : t.hide}
                  </button>
                )}
                {report && !comment.mine && (
                  <a href={`${report}&kommentar=${comment.id}`} rel="nofollow">
                    <Icon name="shield" size={18} />
                    {link}
                  </a>
                )}
                {comment.mine && (
                  <button type="button" onClick={() => remove(comment)}>
                    <Icon name="trash" size={18} />
                    {t.remove}
                  </button>
                )}
              </Menu>
            )}
          </div>
          {replying === comment.id && (
            <Composer
              label={t.replyTo(name)}
              action={t.reply}
              needsName={needsName}
              autoFocus
              onSend={(body, author) => send(body, comment.id, author)}
              onCancel={() => setReplying(null)}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="comments" aria-labelledby="kommentare">
      <h2 id="kommentare" ref={heading} tabIndex={-1}>
        {t.title(count)}
      </h2>
      {visitor ? (
        <p className="sub">
          {signIn && <a href={signIn}>{t.signIn}</a>} {t.signInText}
        </p>
      ) : !may_write ? (
        <p className="sub">{rules.commentsClosed}</p>
      ) : (
        <Composer
          label={t.write}
          action={t.send}
          needsName={needsName && !replying}
          onSend={(body, author) => send(body, undefined, author)}
        />
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {items.length > 0 && (
        <ul>
          {items
            .filter((comment) => !comment.parent_id)
            .map((comment) => {
              const replies = items.filter((c) => c.parent_id === comment.id);
              return (
                <li key={comment.id}>
                  {entry(comment)}
                  {replies.length > 0 && (
                    <ul>
                      {replies.map((reply) => (
                        <li key={reply.id}>{entry(reply)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      )}
      {cursor && (
        <button
          type="button"
          className="btn small self-start"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const page = await api<CommentPage>('GET', `/posts/${postId}/comments?cursor=${cursor}`);
              setItems((list) => [...list, ...page.items.filter((c) => !list.some((x) => x.id === c.id))]);
              setCursor(page.next_cursor);
            })
          }
        >
          {t.older}
        </button>
      )}
      <p className="vh" role="status">
        {said}
      </p>
    </section>
  );
}
