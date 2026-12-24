'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { postDate, postTime } from '@/lib/post-time';
import type { PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { accessOf } from '../area/sections';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { firstImage, POST_ICONS } from '../post-tiles';
import { useNumbers } from './stats';

export const Thumb = ({ post }: { post: PostDraft }) => {
  const image = firstImage(post.media.map((m) => ({ ...m.media, cover_media_id: m.cover_media_id })));
  return (
    <span className="art">
      {image ? (
        <img src={mediaPath(image, 'thumbnail')} alt="" loading="lazy" />
      ) : (
        <Icon name={POST_ICONS[post.type]} size={22} />
      )}
    </span>
  );
};

/** Wann der Beitrag erschien oder erscheint. Ein Entwurf hat noch keinen Zeitpunkt. */
export function usePostTime() {
  const { user } = useArea().data;
  const locale = useLocale();
  return (post: PostDraft) =>
    post.status === 'scheduled' && post.publish_at
      ? postTime(post.publish_at, user.time_zone, locale)
      : post.published_at && post.status !== 'draft'
        ? postDate(post.published_at, user.time_zone, locale)
        : '';
}

export const PostTag = ({ status }: { status: PostDraft['status'] }) => {
  const t = useMessages().studio.tag;
  const tone = { draft: 'warn', scheduled: 'plan', published: '', archived: 'calm', blocked: 'warn' }[status];
  return <span className={`tag ${tone}`}>{t[status]}</span>;
};

/** Alles, was sich mit einem Beitrag ausser Bearbeiten tun lässt. */
export function PostMenu({ post }: { post: PostDraft }) {
  const { area, stats, studio: t } = useMessages();
  const { data, act } = useArea();
  const { creator } = data;
  const to = (method: 'POST' | 'PUT' | 'DELETE', step = '') => {
    const path = `/posts/${post.id}${step}`;
    return () => api(method, path, step === '/publish' ? {} : undefined);
  };
  const option = (icon: IconName, name: string, onClick: () => void) => (
    <button type="button" onClick={onClick}>
      <Icon name={icon} />
      {name}
    </button>
  );
  const live = post.status === 'published';
  if (post.status === 'blocked') return null;
  return (
    <Menu className="icon-btn" label={t.options(post.title || area.untitled)} button={<Icon name="dots" />}>
      {live && creator.status === 'published' && (
        <a href={`${creator.url}/beitrag/${post.slug}`}>
          <Icon name="external" />
          {t.view}
        </a>
      )}
      {(live || post.status === 'archived') && (
        <Link href={`/studio/auswertungen/${post.id}`}>
          <Icon name="poll" />
          {stats.post}
        </Link>
      )}
      {live &&
        (post.pinned
          ? option('pin', t.unpin, () => act(to('DELETE', '/pin'), t.unpinDone))
          : option('pin', t.pin, () => act(to('PUT', '/pin'), t.pinDone)))}
      {post.status === 'scheduled' &&
        option('writing', t.unschedule, () => act(to('POST', '/unschedule'), t.unscheduleDone))}
      {live &&
        option('archive', t.archive, () =>
          act(to('POST', '/archive'), t.archiveDone, to('POST', '/publish')),
        )}
      {post.status === 'archived' &&
        option('posts', t.unarchive, () => act(to('POST', '/publish'), t.unarchiveDone))}
      {option('trash', area.editor.delete, () =>
        act(to('DELETE'), area.editor.postDeleted, to('POST', '/restore')),
      )}
    </Menu>
  );
}

const COUNTS = [
  ['views', 'eye'],
  ['likes', 'heart'],
  ['comments', 'comment'],
] as const;

/** Überschriften der Zahlen. Vorgelesen stehen sie bei jeder Zahl selbst, auf dem Handy ersetzen sie Symbole. */
export const CountsHead = () => {
  const { columns } = useMessages().studio;
  return (
    <div className="counts-head" aria-hidden="true">
      <span>{columns.post}</span>
      <span className="counts">
        {COUNTS.map(([key]) => (
          <span key={key}>{columns[key]}</span>
        ))}
      </span>
    </div>
  );
};

/** Aufrufe, Likes und Kommentare eines Beitrags. Was nie erschienen ist, hat noch keine Zahlen. */
function Counts({ counts }: Pick<PostDraft, 'counts'>) {
  const { columns } = useMessages().studio;
  const { number } = useNumbers();
  if (!counts)
    return (
      <span className="counts empty" aria-hidden="true">
        {COUNTS.map(([key]) => (
          <span key={key}>–</span>
        ))}
      </span>
    );
  return (
    <span className="counts">
      {COUNTS.map(([key, icon]) => (
        <span key={key}>
          <Icon name={icon} size={16} />
          <span className="vh"> {columns[key]}: </span>
          {number(counts[key])}
        </span>
      ))}
    </span>
  );
}

/** Zeile in Listen: öffnet den Editor, daneben die übrigen Möglichkeiten. */
export function PostRow({
  post,
  counted,
  selected,
  onSelect,
}: {
  post: PostDraft;
  /** Zeigt Aufrufe, Likes und Kommentare. */
  counted?: boolean;
  /** Gesetzt, solange mehrere Beiträge zur Auswahl stehen. */
  selected?: boolean;
  onSelect?: (selected: boolean) => void;
}) {
  const { area, guests, studio: t } = useMessages();
  const { open } = useArea();
  const time = usePostTime()(post);
  const body = (
    <>
      <Thumb post={post} />
      <span className="post-info">
        <strong>
          {post.pinned && (
            <>
              <Icon name="pin" size={15} />
              <span className="vh">{t.pinned}: </span>
            </>
          )}
          {post.title || area.untitled}
        </strong>
        <small>
          {t.type[post.type]} · {area.studioView.access[accessOf(post)]}
          {time && ` · ${time}`}
          {post.guest_name && ` · ${guests.by} ${post.guest_name}`}
        </small>
      </span>
      <PostTag status={post.status} />
      {counted && <Counts counts={post.counts} />}
    </>
  );
  if (onSelect)
    return (
      <li className="post-row">
        <label className="post-open">
          <input
            type="checkbox"
            checked={selected}
            disabled={post.status === 'blocked'}
            onChange={({ target }) => onSelect(target.checked)}
          />
          {body}
        </label>
      </li>
    );
  return (
    <li className="post-row">
      {post.status === 'blocked' ? (
        <div className="post-open">{body}</div>
      ) : (
        <button type="button" className="post-open" onClick={() => open({ kind: 'post', id: post.id, post })}>
          {body}
        </button>
      )}
      <PostMenu post={post} />
    </li>
  );
}
