'use client';
import { formatLocale } from '@aera/core/translation';
import { FAN_FILE_MAX_BYTES } from '@aera/core/inbox';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { COMMENT_MAX, COMMENT_MEDIA_MAX, COMMENT_REACTIONS, REACTIONS } from '@aera/core/page';
import { VIDEO_TYPES } from '@aera/core/uploads';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath, mediaPath } from '@/lib/images';
import { postDate } from '@/lib/post-time';
import type { Comment, CommentPage, ReactionCount } from '@/lib/types';
import { Menu } from './area/menu';
import { Badges } from './badges';
import { initials } from './creator-page';
import { Dialog } from './dialog';
import { BanDialog } from './forum/report';
import { useLocale, useMessages } from './i18n';
import { SeenComments } from './fan-notices';
import { Icon } from './icons';
import { EmojiPicker } from './inbox/emoji';
import { FeedActions } from './feed-actions';
import { useReactions } from './use-reactions';
import { useAction } from './use-action';
import { useUpload } from './use-upload';
import { VideoPlayer } from './video-player';

/** So viele Antworten stehen offen da. Sind es mehr, klappt man sie auf. */
const REPLIES_OPEN = 2;
/** So oft schaut die Seite nach, ob ein Video bereit ist, alle fünf Sekunden. */
const PENDING_TRIES = 120;

/** Reaktionen auf einen Beitrag oder Kommentar. Ohne Anmeldung führt jede zur Anmeldung. */
export function Reactions({
  path,
  initial,
  picker,
  signIn,
  readOnly,
}: {
  path: `/posts/${string}` | `/comments/${string}`;
  initial: ReactionCount[];
  /** Name der Auswahl. Damit steht nur «Gefällt mir» fest da, dazu, was schon jemand gewählt hat. */
  picker?: string;
  /** Adresse der Anmeldung, falls niemand angemeldet ist. */
  signIn: string | null;
  readOnly?: boolean;
}) {
  const t = useMessages().comments;
  const { counts, toggle, error } = useReactions(path, initial);
  const choices: readonly string[] = picker ? COMMENT_REACTIONS : REACTIONS;
  const shown = choices.filter((emoji, i) => !picker || i === 0 || counts.some((c) => c.emoji === emoji));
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
          <button
            key={emoji}
            type="button"
            aria-pressed={mine}
            disabled={readOnly}
            onClick={() => toggle(emoji)}
          >
            {content}
          </button>
        );
      })}
      {picker && !signIn && !readOnly && (
        <Menu className="add-reaction" label={picker} button={<Icon name="smile" size={18} />}>
          {choices.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={t.emoji[emoji]}
              aria-pressed={counts.some((c) => c.emoji === emoji && c.mine)}
              onClick={() => toggle(emoji)}
            >
              {emoji}
            </button>
          ))}
        </Menu>
      )}
      <p className="err" role="alert">
        {error}
      </p>
    </div>
  );
}

export interface CommentDraft {
  body: string;
  media_ids?: string[];
  author_name?: string;
}

/** Eingabe für einen neuen Kommentar, eine Antwort oder eine Änderung. */
export function Composer({
  label,
  action,
  initial = '',
  postId,
  mayBeEmpty = false,
  needsName = false,
  autoFocus = false,
  onSend,
  onCancel,
}: {
  label: string;
  action: string;
  initial?: string;
  /** Beitrag, zu dem Bilder und Videos hochgeladen werden. Beim Ändern bleiben sie, wie sie sind. */
  postId?: string;
  /** Neben einem Bild darf der Text fehlen. */
  mayBeEmpty?: boolean;
  needsName?: boolean;
  autoFocus?: boolean;
  onSend: (draft: CommentDraft) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const t = useMessages();
  const c = t.comments;
  const id = useId();
  const [text, setText] = useState(initial);
  const [name, setName] = useState('');
  const [files, setFiles] = useState<{ id: string; video: boolean }[]>([]);
  const [problem, setProblem] = useState('');
  const [missing, setMissing] = useState<'text' | 'name' | null>(null);
  const { run, pending, error } = useAction();
  const upload = useUpload('community', undefined, undefined, postId);
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const full = files.length >= COMMENT_MEDIA_MAX;

  async function pick(list: File[]) {
    setProblem(files.length + list.length > COMMENT_MEDIA_MAX ? c.mediaMax(COMMENT_MEDIA_MAX) : '');
    for (const file of list.slice(0, COMMENT_MEDIA_MAX - files.length)) {
      const kind = file.type.startsWith('video/') ? 'video' : 'image';
      if (!upload.valid(file, kind)) return;
      if (file.size > FAN_FILE_MAX_BYTES) return setProblem(c.mediaTooLarge);
      const media = await upload.upload(file, kind);
      if (!media) return;
      setFiles((all) => [...all, { id: media.id, video: kind === 'video' }]);
    }
  }
  const insert = (emoji: string) => {
    const { selectionStart: start, selectionEnd: end } = field.current!;
    // Nach einem Wort ein Abstand, zwischen Smileys keiner.
    const added = (/[\p{L}\p{N}\p{P}]$/u.test(text.slice(0, start)) ? ' ' : '') + emoji;
    const next = text.slice(0, start) + added + text.slice(end);
    if (next.length > COMMENT_MAX) return;
    setText(next);
    const at = start + added.length;
    requestAnimationFrame(() => field.current?.setSelectionRange(at, at));
  };
  const remove = (file: string) => {
    setProblem('');
    setFiles((all) => all.filter((other) => other.id !== file));
    field.current?.focus();
  };
  return (
    <form
      className="comment-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (upload.busy) return;
        const gap =
          !text.trim() && !files.length && !mayBeEmpty ? 'text' : needsName && !name.trim() ? 'name' : null;
        setMissing(gap);
        if (gap) return (gap === 'text' ? field : nameField).current?.focus();
        void run('send', async () => {
          await onSend({
            body: text.trim(),
            ...(files.length && { media_ids: files.map((file) => file.id) }),
            ...(needsName && { author_name: name.trim() }),
          });
          setText('');
          setFiles([]);
          setProblem('');
        });
      }}
      onPaste={(event) => {
        const images = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'));
        if (!images.length || !postId || upload.busy || full) return;
        event.preventDefault();
        void pick(images);
      }}
    >
      <div className="comment-box">
        <label className="vh" htmlFor={id}>
          {label}
        </label>
        <textarea
          ref={field}
          id={id}
          rows={1}
          maxLength={COMMENT_MAX}
          placeholder={label}
          value={text}
          autoFocus={autoFocus}
          aria-invalid={missing === 'text'}
          aria-describedby={`${id}-fehler`}
          onChange={({ target }) => setText(target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
        {files.length > 0 && (
          <ul className="chat-chosen">
            {files.map((file, i) => (
              <li key={file.id}>
                {file.video ? (
                  <span className="chosen-video">
                    <Icon name="film" />
                  </span>
                ) : (
                  <img src={mediaPath(file.id, 'thumbnail')} alt="" />
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={c.removeMedia(i + 1)}
                  onClick={() => remove(file.id)}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="comment-row">
          {postId && (
            <>
              <button
                type="button"
                className="icon-btn"
                aria-label={c.addMedia}
                title={c.addMedia}
                aria-disabled={upload.busy || full}
                onClick={() => !upload.busy && !full && input.current?.click()}
              >
                <Icon name="picture" />
              </button>
              <input
                ref={input}
                type="file"
                hidden
                multiple
                accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(',')}
                aria-label={c.addMedia}
                onChange={({ target }) => {
                  void pick([...(target.files ?? [])]);
                  target.value = '';
                }}
              />
            </>
          )}
          <EmojiPicker onPick={insert} />
          <span className="sub" role="status">
            {upload.busy && c.uploading(Math.round(upload.progress * 100))}
          </span>
          {onCancel && (
            <button type="button" className="btn small quiet" onClick={onCancel}>
              {c.cancel}
            </button>
          )}
          <button className="btn small primary" aria-disabled={pending !== null || upload.busy}>
            {action}
          </button>
        </div>
      </div>
      {needsName && (
        <div className="field">
          <label htmlFor={`${id}-name`}>{c.name}</label>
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
          <small id={`${id}-hinweis`}>{c.nameHint}</small>
        </div>
      )}
      <p className="err" role="alert" id={`${id}-fehler`}>
        {missing === 'text'
          ? c.missing
          : missing === 'name'
            ? c.nameMissing
            : problem || upload.error || error}
      </p>
    </form>
  );
}

/** Bilder und Videos an einem Kommentar. */
export function CommentMedia({ comment, name }: { comment: Comment; name: string }) {
  const t = useMessages().comments;
  const images = comment.media.filter((media) => media.kind === 'image');
  return (
    <>
      {images.length > 0 && (
        <div className="comment-images" data-count={images.length}>
          {images.map((media) => (
            <a key={media.id} href={mediaPath(media.id)} target="_blank" rel="noopener">
              <img
                src={mediaPath(media.id)}
                alt={media.alt_text ?? t.mediaBy(name)}
                width={media.width ?? undefined}
                height={media.height ?? undefined}
                loading="lazy"
              />
            </a>
          ))}
        </div>
      )}
      {comment.media
        .filter((media) => media.kind === 'video')
        .map((media) => (
          <div key={media.id} className="comment-video">
            <VideoPlayer media={media} artist={name} />
          </div>
        ))}
      {comment.media_pending && <small className="comment-note">{t.mediaPending}</small>}
    </>
  );
}

/** Fragt nach, bevor ein Kommentar samt Antworten verschwindet. */
export function RemoveComment({
  onRemove,
  onClose,
}: {
  onRemove: () => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useMessages().comments;
  const { run, pending, error } = useAction();
  return (
    <Dialog title={t.removeTitle} onClose={onClose}>
      <p>{t.removeText}</p>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="btn danger"
          aria-disabled={pending !== null}
          onClick={() =>
            run('remove', async () => {
              await onRemove();
              onClose();
            })
          }
        >
          {t.remove}
        </button>
      </div>
    </Dialog>
  );
}

/** «vor 5 Minuten», nach einer Woche das Datum. Der Server kennt nur das Datum, sonst passte beides nicht zusammen. */
function Ago({ at }: { at: string }) {
  const locale = useLocale();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);
  const date = postDate(at, 'Europe/Zurich', locale);
  const minutes = now === null ? Infinity : Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  const relative = new Intl.RelativeTimeFormat(formatLocale(locale), { numeric: 'auto' });
  const text =
    minutes >= 7 * 1440
      ? date
      : minutes >= 1440
        ? relative.format(-Math.floor(minutes / 1440), 'day')
        : minutes >= 60
          ? relative.format(-Math.floor(minutes / 60), 'hour')
          : minutes
            ? relative.format(-minutes, 'minute')
            : relative.format(0, 'second');
  return (
    <time dateTime={at} title={date}>
      {text}
    </time>
  );
}

/** Kommentare unter einem Beitrag (I-7). Antworten stehen eingerückt unter ihrem Kommentar. */
interface DiscussionProps {
  handle: string;
  signIn: string | null;
  /** Meldeformular zum Beitrag, ergänzt um den jeweiligen Kommentar. */
  report?: string;
  platform?: string;
  /** Website-Editor: leer für den Inhaber, sonst die Abfrage der simulierten Rolle. */
  previewQuery?: string;
  /** In der eingebetteten Vorschau findet kein echter Seitenwechsel mit #kommentare statt. */
  focusComments?: boolean;
}

export function PostDiscussion({
  post,
  first,
  saved,
  href,
  onCommentCount,
  ...props
}: DiscussionProps & {
  post: { id: string; title: string; reactions: ReactionCount[]; total: number };
  first?: CommentPage | null;
  saved: boolean;
  href: string;
  onCommentCount?: (count: number | undefined) => void;
}) {
  const [count, setCount] = useState(first?.total ?? post.total);
  const [enabled, setEnabled] = useState(first?.enabled ?? false);
  useEffect(() => {
    onCommentCount?.(enabled ? count : undefined);
  }, [count, enabled, onCommentCount]);
  return (
    <>
      <FeedActions
        post={{ ...post, open: true, comments: enabled ? count : null }}
        href={href}
        signIn={props.signIn}
        saved={saved}
        list={`${props.platform ?? ''}/leseliste`}
        preview={props.previewQuery !== undefined}
      />
      {/* Sind Kommentare aus, kann der Creator sie hier wieder einschalten. */}
      {first && (enabled || first.viewer.role === 'creator') && (
        <Comments
          {...props}
          postId={post.id}
          first={first}
          count={count}
          setCount={setCount}
          enabled={enabled}
          setEnabled={setEnabled}
        />
      )}
    </>
  );
}

function Comments({
  postId,
  handle,
  first,
  count,
  setCount,
  enabled,
  setEnabled,
  signIn,
  report,
  platform = '',
  previewQuery,
  focusComments,
}: DiscussionProps & {
  postId: string;
  first: CommentPage;
  count: number;
  setCount: React.Dispatch<React.SetStateAction<number>>;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}) {
  const {
    comments: t,
    report: { link },
    rules,
    forum,
  } = useMessages();
  const locale = useLocale();
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [needsName, setNeedsName] = useState(first.viewer.needs_name);
  const [replying, setReplying] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  /** Aufgeklappte Gespräche. */
  const [opened, setOpened] = useState<string[]>([]);
  const [ask, setAsk] = useState<{ kind: 'remove' | 'ban'; comment: Comment } | null>(null);
  const removed = useRef(false);
  // Der Knopf, der den Dialog öffnete, ist mit dem Kommentar weg. Erst wenn der Dialog zu ist, geht der Fokus weiter.
  useEffect(() => {
    if (ask || !removed.current) return;
    removed.current = false;
    heading.current?.focus();
  }, [ask]);
  const [said, setSaid] = useState('');
  /** Hinweis, der stehen bleibt, etwa dass der Kommentar auf Freigabe wartet. */
  const [notice, setNotice] = useState('');
  const { run, pending, error } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusComments) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'center' });
  }, [focusComments]);
  const { role, may_write, ban } = first.viewer;
  const [live, setLive] = useState(false);
  const readOnly = previewQuery !== undefined && !live;
  const canActivate = previewQuery === '' && role === 'creator';
  const visitor = role === 'visitor';
  // Auch von einer Creator-Domain aus nach der Anmeldung wieder direkt zur Diskussion.
  const login = visitor && signIn ? new URL(signIn) : null;
  const next = login?.searchParams.get('weiter');
  if (login && next) login.searchParams.set('weiter', next + '#kommentare');
  const creator = role === 'creator' && !readOnly;
  /** Zahl der sichtbaren Kommentare eines Gesprächs, so wie die API sie zählt. */
  const weight = (list: Comment[], comment: Comment) =>
    comment.hidden || list.find((c) => c.id === comment.parent_id)?.hidden
      ? 0
      : 1 + list.filter((c) => c.parent_id === comment.id && !c.hidden).length;

  // Ein Video braucht nach dem Senden noch etwas. Danach steht es von selbst da.
  const waiting = items
    .filter((c) => c.media_pending)
    .map((c) => c.id)
    .join();
  useEffect(() => {
    if (!waiting || readOnly) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (++tries >= PENDING_TRIES) clearInterval(timer);
      for (const id of waiting.split(','))
        api<Comment>('GET', `/comments/${id}`).then(
          (next) => setItems((list) => list.map((c) => (c.id === id ? next : c))),
          () => {},
        );
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, readOnly]);

  async function send(draft: CommentDraft, parent_id?: string) {
    const made = await api<Comment>('POST', `/posts/${postId}/comments`, { ...draft, parent_id });
    setItems((list) => {
      if (!made.parent_id) {
        const at = list.findLastIndex((c) => c.pinned);
        const end = at < 0 ? 0 : at + 1 + list.filter((c) => c.parent_id === list[at]!.id).length;
        return list.toSpliced(end, 0, made);
      }
      const last = list.findLastIndex((c) => c.id === made.parent_id || c.parent_id === made.parent_id);
      return list.toSpliced(last + 1, 0, made);
    });
    if (made.parent_id) setOpened((all) => [...all, made.parent_id!]);
    if (!made.hidden) setCount((n) => n + 1);
    setNeedsName(false);
    setReplying(null);
    setNotice(made.hidden ? t.held : '');
    setSaid(made.hidden ? '' : t.sent);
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
    setNotice(data.body !== undefined && next.hidden && !comment.hidden ? t.held : '');
  }
  async function remove(comment: Comment) {
    await api('DELETE', `/comments/${comment.id}`);
    setCount((n) => n - weight(items, comment));
    setItems((list) => list.filter((c) => c.id !== comment.id && c.parent_id !== comment.id));
    setSaid(t.removed);
    removed.current = true;
  }
  const toggleAll = () =>
    run('enabled', async () => {
      await api('PATCH', `/posts/${postId}/comments`, { enabled: !enabled });
      if (!enabled) {
        const page = await api<CommentPage>('GET', `/posts/${postId}/comments`);
        setItems(page.items);
        setCursor(page.next_cursor);
        if (page.total !== undefined) setCount(page.total);
      }
      setEnabled(!enabled);
      setSaid(enabled ? t.off : '');
    });

  const more = (comment: Comment, name: string) => {
    if (readOnly) return null;
    const { mine, author, hidden } = comment;
    const reportable = report && !mine;
    if (!mine && !creator && !reportable) return null;
    return (
      <Menu className="icon-btn" label={t.more(name)} button={<Icon name="dots" size={18} />}>
        {mine && (may_write || creator) && (
          <button type="button" onClick={() => setEditing(comment.id)}>
            <Icon name="edit" size={18} />
            {t.edit}
          </button>
        )}
        {creator && !comment.parent_id && !hidden && (
          <button
            type="button"
            onClick={() => run('pin', () => change(comment, { pinned: !comment.pinned }))}
          >
            <Icon name="pin" size={18} />
            {comment.pinned ? t.unpin : t.pin}
          </button>
        )}
        {creator && !mine && (
          <button type="button" onClick={() => run('hide', () => change(comment, { hidden: !hidden }))}>
            <Icon name="eye" size={18} />
            {hidden ? t.show : t.hide}
          </button>
        )}
        {(mine || creator) && (
          <button type="button" onClick={() => setAsk({ kind: 'remove', comment })}>
            <Icon name="trash" size={18} />
            {t.remove}
          </button>
        )}
        {creator && !author.is_creator && (
          <button type="button" onClick={() => setAsk({ kind: 'ban', comment })}>
            <Icon name="lock" size={18} />
            {t.ban}
          </button>
        )}
        {reportable && (
          <a href={`${report}&kommentar=${comment.id}`} rel="nofollow">
            <Icon name="shield" size={18} />
            {link}
          </a>
        )}
      </Menu>
    );
  };

  const entry = (comment: Comment) => {
    const { author } = comment;
    const name = author.name || t.unnamed;
    return (
      <article className={comment.hidden ? 'comment concealed' : 'comment'} aria-label={name}>
        <span className="face" aria-hidden="true">
          {author.avatar ? <img src={imagePath(author.avatar)} alt="" /> : initials(name)}
        </span>
        <div>
          {comment.pinned && (
            <small className="comment-note">
              <Icon name="pin" size={14} /> {t.pinned}
            </small>
          )}
          {editing === comment.id ? (
            <Composer
              label={t.edit}
              action={t.save}
              initial={comment.body}
              mayBeEmpty={comment.media.length > 0 || comment.media_pending}
              autoFocus
              onSend={({ body }) => change(comment, { body })}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div className="comment-bubble">
              <p className="comment-head">
                <strong>{name}</strong>
                {author.is_creator && <span className="tag">{t.creator}</span>}
                <Badges list={author.loyalty.slice(0, 1)} />
              </p>
              {(comment.body || comment.reply_to) && (
                <p className="comment-text">
                  {comment.reply_to && (
                    <span className="mention">@{comment.reply_to.name || t.unnamed} </span>
                  )}
                  {comment.body}
                </p>
              )}
            </div>
          )}
          <CommentMedia comment={comment} name={name} />
          {comment.hidden && <small className="comment-note">{t.hidden}</small>}
          <div className="comment-tools">
            <small>
              <Ago at={comment.created_at} />
              {comment.edited && ` · ${t.edited}`}
            </small>
            <Reactions
              path={`/comments/${comment.id}`}
              initial={comment.reactions}
              picker={t.react(name)}
              signIn={login?.href ?? null}
              readOnly={readOnly}
            />
            {!readOnly && !visitor && may_write && !comment.hidden && (
              <button
                type="button"
                className="comment-reply"
                aria-label={t.replyTo(name)}
                onClick={() => setReplying(comment.id)}
              >
                {t.reply}
              </button>
            )}
            {more(comment, name)}
          </div>
          {replying === comment.id && (
            <Composer
              label={t.replyTo(name)}
              action={t.reply}
              postId={postId}
              needsName={needsName}
              autoFocus
              onSend={(draft) => send(draft, comment.id)}
              onCancel={() => setReplying(null)}
            />
          )}
        </div>
      </article>
    );
  };

  const thread = (comment: Comment) => {
    const replies = items.filter((c) => c.parent_id === comment.id);
    const many = replies.length > REPLIES_OPEN;
    const open = !many || opened.includes(comment.id);
    return (
      <li key={comment.id}>
        {entry(comment)}
        {many && (
          <button
            type="button"
            className="comment-more"
            aria-expanded={open}
            onClick={() =>
              setOpened((all) => (open ? all.filter((id) => id !== comment.id) : [...all, comment.id]))
            }
          >
            <Icon name={open ? 'up' : 'down'} size={16} />
            {open ? t.fewer : t.replies(replies.length)}
          </button>
        )}
        {open && replies.length > 0 && (
          <ul>
            {replies.map((reply) => (
              <li key={reply.id}>{entry(reply)}</li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <section className="comments" aria-labelledby="kommentare">
      {creator && <SeenComments postId={postId} />}
      <header>
        <h2 id="kommentare" ref={heading} tabIndex={-1}>
          {t.title(enabled ? count : 0)}
        </h2>
        {creator && (
          <Menu className="icon-btn" label={t.manage} button={<Icon name="settings" size={20} />}>
            <button type="button" onClick={toggleAll}>
              <Icon name="chat" size={18} />
              {enabled ? t.turnOff : t.turnOn}
            </button>
            <a href={`${platform}/studio/kommentare`}>
              <Icon name="shield" size={18} />
              {t.all}
            </a>
          </Menu>
        )}
      </header>
      {canActivate && (
        <div>
          <p className="sub">
            {live
              ? 'Du handelst als Creator. Änderungen gelten sofort im veröffentlichten Beitrag.'
              : 'Hier siehst du die echten Kommentare zu diesem Beitrag. Änderungen werden sofort veröffentlicht.'}
          </p>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setReplying(null);
              setEditing(null);
              setLive(!live);
            }}
          >
            {live ? 'Zur Leseansicht' : enabled ? 'Als Creator kommentieren' : 'Kommentare verwalten'}
          </button>
        </div>
      )}
      {!enabled ? (
        <p className="sub">{t.off}</p>
      ) : readOnly ? (
        !canActivate && (
          <p className="sub">
            {visitor
              ? 'Gäste müssen sich zum Kommentieren anmelden.'
              : 'In der Vorschau kannst du Kommentare und Antworten lesen.'}
          </p>
        )
      ) : visitor ? (
        <p className="sub">
          {login && <a href={login.href}>{t.signIn}</a>} {t.signInText}
        </p>
      ) : ban ? (
        <p className="sub">
          {forum.ban[ban.kind]}
          {ban.ends_at && ` (${forum.ban.until} ${postDate(ban.ends_at, 'Europe/Zurich', locale)})`}.{' '}
          {t.reason}: {ban.reason}
        </p>
      ) : !may_write ? (
        <p className="sub">{rules.commentsClosed}</p>
      ) : (
        <Composer
          label={t.write}
          action={t.send}
          postId={postId}
          needsName={needsName && !replying}
          onSend={(draft) => send(draft)}
        />
      )}
      {notice && (
        <p className="comment-held" role="status">
          {notice}
        </p>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {enabled && items.length > 0 && <ul>{items.filter((comment) => !comment.parent_id).map(thread)}</ul>}
      {enabled && !items.length && (readOnly || !visitor) && (
        <p className="sub">{readOnly ? 'Noch keine Kommentare.' : t.empty}</p>
      )}
      {enabled && cursor && (
        <button
          type="button"
          className="btn small self-start"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const query = new URLSearchParams(previewQuery);
              query.set('cursor', cursor);
              const page = await api<CommentPage>('GET', `/posts/${postId}/comments?${query}`);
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
      {ask?.kind === 'remove' && (
        <RemoveComment onRemove={() => remove(ask.comment)} onClose={() => setAsk(null)} />
      )}
      {ask?.kind === 'ban' && (
        <BanDialog
          handle={handle}
          person={{ user_id: ask.comment.author.user_id, name: ask.comment.author.name || t.unnamed }}
          text={t.banText}
          onDone={() => setNotice(t.banned(ask.comment.author.name || t.unnamed))}
          onClose={() => setAsk(null)}
        />
      )}
    </section>
  );
}
