'use client';
import { formatLocale } from '@aera/core/translation';
import { REACTIONS } from '@aera/core/page';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { syncReadingList } from '@/lib/reading-list';
import type { ReactionCount } from '@/lib/types';
import { Menu } from './area/menu';
import { Dialog } from './dialog';
import { SavePost } from './reading-list';
import { useReactions } from './use-reactions';
import { useLocale, useMessages } from './i18n';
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

/** Über Bedienelementen bleibt die Leiste im Textfluss. Gemessen wird ihr Platz am Fensterrand,
 * unabhängig davon, ob sie dort gerade schwebt oder bereits am Beitragsende steht. */
function usePostDock(detail: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = ref.current;
    if (!detail || !bar) return;
    const controls = bar
      .closest('.article')
      ?.querySelectorAll(':scope > :is(.attached, .poll, .choices), :scope > .player .player-panel');
    if (!controls?.length) return;
    let observer: IntersectionObserver;
    const watch = () => {
      observer?.disconnect();
      const inset = parseFloat(getComputedStyle(bar).bottom);
      const top = Math.max(0, window.innerHeight - inset - bar.offsetHeight - 4);
      const overlaps = new Set<Element>();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) overlaps.add(entry.target);
            else overlaps.delete(entry.target);
          }
          bar.toggleAttribute('data-inline', overlaps.size > 0);
        },
        { rootMargin: `-${top}px 0px -${Math.max(0, inset - 4)}px` },
      );
      controls.forEach((element) => observer.observe(element));
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', watch);
    };
  }, [detail]);
  return ref;
}

/** Gefällt mir, Kommentare, Teilen und weitere Aktionen. Ohne Anmeldung führt der Weg zuerst dorthin. */
export type FeedChange = { saved?: boolean; reactions?: ReactionCount[] };
export function FeedActions({
  onChange,
  post,
  href,
  signIn,
  report,
  saved: initial,
  list,
  preview,
}: {
  onChange?: (change: FeedChange) => void;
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
  /** Auf der Beitragsseite hat die Leseliste einen eigenen Platz unter der Leiste. */
  list?: string;
  preview?: boolean;
}) {
  const messages = useMessages();
  const t = messages.postDisplay.feed;
  const dock = usePostDock(!!list);
  const locale = useLocale();
  const {
    counts,
    toggle,
    pending,
    error: reactionError,
  } = useReactions(`/posts/${post.id}`, post.reactions, (reactions) => onChange?.({ reactions }));
  const liked = counts.some((r) => r.emoji === HEART && r.mine);
  const likes = counts.reduce((sum, { count }) => sum + count, 0);
  const number = (n: number) =>
    n < 1000
      ? n
      : n.toLocaleString(formatLocale(locale), { notation: 'compact', maximumSignificantDigits: 2 });
  const [recommend, setRecommend] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const closeRecommendation = () => {
    setRecommend('');
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  const [saved, setSaved] = useState(initial);
  const [note, setNote] = useState('');
  const { run, error } = useAction();
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const share = async () => {
    if (!href) return;
    const url = new URL(href, location.href).href;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: post.title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote(t.copied);
    } catch {
      setNote(t.notCopied);
    }
  };
  const save = () =>
    run('save', async () => {
      await api(saved ? 'DELETE' : 'PUT', `/library/reading-list/${post.id}`);
      setSaved(!saved);
      onChange?.({ saved: !saved });
      setNote(saved ? t.dropped : t.saved);
      syncReadingList().catch((err) => console.error(err));
    });

  const heart = (
    <>
      <Icon name="heart" size={20} />
      <span className="vh">{t.like}</span>
      <span>
        <span className="vh">{messages.comments.reactions}: </span>
        {number(likes)}
      </span>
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
      <div
        ref={dock}
        className={list ? 'feed-actions post-dock' : 'feed-actions'}
        role="group"
        aria-label={messages.comments.reactions}
      >
        {!post.open ? (
          likes > 0 && (
            <span className="post-control">
              <Icon name="heart" size={20} />
              <span className="vh">{messages.comments.reactions}: </span>
              {number(likes)}
            </span>
          )
        ) : signIn && !preview ? (
          <a className="post-control" href={signIn}>
            {heart}
          </a>
        ) : (
          <button
            type="button"
            className="post-control"
            aria-pressed={liked}
            disabled={preview}
            aria-disabled={preview || pending !== null}
            onClick={preview ? undefined : () => toggle(HEART)}
          >
            {heart}
          </button>
        )}
        {post.comments !== null && (post.open || post.comments > 0) && (
          <a
            className="post-control"
            href={list ? '#kommentare' : href && `${href}#kommentare`}
            onClick={
              preview && list
                ? (e) => {
                    e.preventDefault();
                    const title = e.currentTarget
                      .closest('.article')
                      ?.querySelector<HTMLElement>('#kommentare');
                    title?.focus({ preventScroll: true });
                    title?.scrollIntoView({ block: 'center' });
                  }
                : undefined
            }
          >
            <Icon name="comment" size={20} />
            <span aria-hidden="true">{number(post.comments)}</span>
            <span className="vh">{messages.comments.title(post.comments)}</span>
          </a>
        )}
        <button
          type="button"
          className="post-control post-recommend"
          aria-label={t.recommend}
          disabled={preview}
          aria-haspopup="dialog"
          ref={trigger}
          onClick={preview || !href ? undefined : () => setRecommend(new URL(href, location.href).href)}
        >
          <Icon name="repeat" size={20} />
        </button>
        <button
          type="button"
          className="post-control"
          aria-label={t.share}
          disabled={preview}
          onClick={preview ? undefined : share}
        >
          <Icon name="share" size={20} />
        </button>
        {!list && (post.open || report) && (
          <Menu
            className="post-control"
            label={t.actions(post.title)}
            button={<Icon name="dots" size={20} />}
          >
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
        <span className="feed-note" role="alert">
          {reactionError || error}
        </span>
      </div>
      {list && !preview && (
        <div className="post-extras">
          <Menu
            className="btn small"
            button={
              <>
                <Icon name="smile" size={16} />
                {messages.comments.reactions}
              </>
            }
          >
            {REACTIONS.map((emoji) => {
              const reaction = counts.find((r) => r.emoji === emoji);
              const label = (
                <>
                  <span aria-hidden="true">{emoji}</span>
                  {messages.comments.emoji[emoji]} {reaction?.count}
                </>
              );
              return signIn ? (
                <a key={emoji} href={signIn}>
                  {label}
                </a>
              ) : (
                <button
                  key={emoji}
                  type="button"
                  aria-pressed={!!reaction?.mine}
                  aria-disabled={pending !== null}
                  onClick={() => toggle(emoji)}
                >
                  {label}
                </button>
              );
            })}
          </Menu>
          <SavePost postId={post.id} initial={initial} list={list} signIn={signIn} />
        </div>
      )}
      {recommend && (
        <Dialog title={t.recommend} onClose={closeRecommendation}>
          <p>{post.title}</p>
          {[
            [
              'X',
              `https://twitter.com/intent/tweet?url=${encodeURIComponent(recommend)}&text=${encodeURIComponent(post.title)}`,
            ],
            [
              'Bluesky',
              `https://bsky.app/intent/compose?text=${encodeURIComponent(post.title + ' ' + recommend)}`,
            ],
            ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(post.title + ' ' + recommend)}`],
            [
              messages.notifications.email,
              `mailto:?subject=${encodeURIComponent(post.title)}&body=${encodeURIComponent(recommend)}`,
            ],
          ].map(([name, url]) => (
            <a key={name} className="btn" target="_blank" rel="noopener noreferrer" href={url}>
              {name}
              <Icon name="share" size={16} />
            </a>
          ))}
          <button type="button" className="btn" onClick={closeRecommendation}>
            {messages.comments.cancel}
          </button>
        </Dialog>
      )}
    </>
  );
}
