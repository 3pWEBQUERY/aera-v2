'use client';
import { REACTIONS } from '@aera/core/page';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { syncReadingList } from '@/lib/reading-list';
import type { ReactionCount } from '@/lib/types';
import { Menu } from './area/menu';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

/** Ab so vielen Zeichen ist der Text sicher gekürzt; genau misst es erst der Browser. */
const LONG = 280;
/** So lange steht eine Bestätigung neben den Knöpfen. */
const NOTE_MS = 3000;
const [HEART] = REACTIONS;

/** Drei Zeilen Text, auf Wunsch der ganze. */
export function FeedText({
  text,
  more,
  children,
}: {
  text: string;
  /** Es gibt mehr zu lesen als `text`. */
  more: boolean;
  /** Der ganze Text mit seinen Auszeichnungen. */
  children: React.ReactNode;
}) {
  const t = useMessages().postDisplay.feed;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(text.length > LONG);
  const short = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const element = short.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setCut(element.scrollHeight > element.clientHeight + 2));
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, text]);
  return (
    <>
      <div id={id} className="feed-copy">
        {open ? (
          children || <p className="cp-text">{text}</p>
        ) : (
          <p className="feed-short" ref={short}>
            {text}
          </p>
        )}
      </div>
      {(open || cut || more) && (
        <button
          type="button"
          className="feed-more"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? t.less : t.more}
        </button>
      )}
    </>
  );
}

/** Gefällt mir, Kommentare, Teilen und weitere Aktionen. Ohne Anmeldung führt der Weg zuerst dorthin. */
export function FeedActions({
  post,
  href,
  signIn,
  report,
  saved: initial,
  preview,
}: {
  post: {
    id: string;
    title: string;
    open: boolean;
    reactions: ReactionCount[];
    /** null, wenn es keine gibt oder die Zahl verborgen ist. */
    comments: number | null;
  };
  href?: string;
  signIn: string | null;
  report?: string;
  saved: boolean;
  preview?: boolean;
}) {
  const messages = useMessages();
  const t = messages.postDisplay.feed;
  const [liked, setLiked] = useState(post.reactions.some((r) => r.emoji === HEART && r.mine));
  const [likes, setLikes] = useState(post.reactions.reduce((sum, { count }) => sum + count, 0));
  const [saved, setSaved] = useState(initial);
  const [note, setNote] = useState('');
  const { run, pending, error } = useAction();
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const like = () =>
    run('like', async () => {
      const show = (on: boolean) => {
        setLiked(on);
        setLikes((n) => n + (on ? 1 : -1));
      };
      show(!liked);
      try {
        await (liked
          ? api('DELETE', `/posts/${post.id}/reaction?emoji=${encodeURIComponent(HEART)}`)
          : api('PUT', `/posts/${post.id}/reaction`, { emoji: HEART }));
      } catch (err) {
        show(liked);
        throw err;
      }
    });
  const share = async () => {
    const url = new URL(href!, location.href).href;
    // Am Computer ist der kopierte Link schneller am Ziel als das Fenster des Systems.
    if (navigator.share && matchMedia('(pointer: coarse)').matches)
      return void navigator.share({ title: post.title, url }).catch(() => {});
    await navigator.clipboard.writeText(url).then(
      () => setNote(t.copied),
      () => setNote(t.notCopied),
    );
  };
  const save = () =>
    run('save', async () => {
      await api(saved ? 'DELETE' : 'PUT', `/library/reading-list/${post.id}`);
      setSaved(!saved);
      setNote(saved ? t.dropped : t.saved);
      syncReadingList().catch((err) => console.error(err));
    });

  const heart = (
    <>
      <Icon name="heart" size={20} />
      <span className="vh">{t.like}</span>
      {likes > 0 && (
        <span>
          <span className="vh">{messages.comments.reactions}: </span>
          {likes}
        </span>
      )}
    </>
  );
  const keep = (
    <>
      <Icon name="bookmark" size={18} />
      {saved ? messages.reading.drop : messages.reading.add}
    </>
  );
  return (
    <>
      <div className="feed-actions">
        {!post.open ? (
          likes > 0 && (
            <span className="pill">
              <Icon name="heart" size={20} />
              <span className="vh">{messages.comments.reactions}: </span>
              {likes}
            </span>
          )
        ) : signIn && !preview ? (
          <a className="pill" href={signIn}>
            {heart}
          </a>
        ) : (
          <button
            type="button"
            className="pill"
            aria-pressed={liked}
            aria-disabled={pending === 'like'}
            onClick={preview ? undefined : like}
          >
            {heart}
          </button>
        )}
        {post.comments !== null && (post.open || post.comments > 0) && (
          <a className="pill" href={href && `${href}#kommentare`}>
            <Icon name="comment" size={20} />
            {post.comments > 0 && <span aria-hidden="true">{post.comments}</span>}
            <span className="vh">{messages.comments.title(post.comments)}</span>
          </a>
        )}
        <button type="button" className="pill" aria-label={t.share} onClick={preview ? undefined : share}>
          <Icon name="share" size={20} />
        </button>
        {(post.open || report) && (
          <Menu className="pill" label={t.actions(post.title)} button={<Icon name="dots" size={20} />}>
            {post.open &&
              (signIn && !preview ? (
                <a href={signIn}>{keep}</a>
              ) : (
                <button type="button" onClick={preview ? undefined : save}>
                  {keep}
                </button>
              ))}
            {report && (
              <a href={report} rel="nofollow">
                <Icon name="shield" size={18} />
                {messages.report.link}
              </a>
            )}
          </Menu>
        )}
        <span className="feed-note" role="status">
          {note}
        </span>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
    </>
  );
}
