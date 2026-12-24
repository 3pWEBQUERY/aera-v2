'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { StudioComment } from '@/lib/types';
import { useArea } from '../area/area';
import { Composer } from '../comments';
import { useMessages } from '../i18n';
import { Face, useDay } from './member-parts';
import { Shell } from './shell';

const PATH = '/studio/kommentare';
const pathOf = (hidden: boolean, cursor?: string) => {
  const query = new URLSearchParams({ ...(hidden && { filter: 'verborgen' }), ...(cursor && { cursor }) });
  return query.size ? `${PATH}?${query}` : PATH;
};

/** Kommentare aller Beiträge an einem Ort (I-7, ST-9), der neuste zuerst. */
export function StudioComments({
  items,
  hidden,
  older,
  paged,
}: {
  items: StudioComment[];
  /** Nur ausgeblendete. */
  hidden: boolean;
  older: string | null;
  paged: boolean;
}) {
  const t = useMessages().moderation;
  return (
    <Shell view="comments">
      <nav className="segments self-start" aria-label={t.filter}>
        <Link href={pathOf(false)} aria-current={hidden ? undefined : 'page'}>
          {t.all}
        </Link>
        <Link href={pathOf(true)} aria-current={hidden ? 'page' : undefined}>
          {t.hidden}
        </Link>
      </nav>
      {items.length ? (
        <ul className="panel moderation">
          {items.map((item) => (
            <Entry key={item.comment.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="panel nothing">{hidden ? t.noneHidden : t.none}</p>
      )}
      {(paged || older) && (
        <nav className="actions" aria-label={t.older}>
          {paged && (
            <Link className="btn" href={pathOf(hidden)}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={pathOf(hidden, older)}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
    </Shell>
  );
}

function Entry({ item: { comment, post } }: { item: StudioComment }) {
  const { moderation: t, comments, area } = useMessages();
  const { data, act, say, refresh } = useArea();
  const day = useDay();
  const [replying, setReplying] = useState(false);
  const name = comment.author.name || comments.unnamed;
  const title = post.title || area.untitled;
  const conceal = (hide: boolean) =>
    act(
      () => api('PATCH', `/comments/${comment.id}`, { hidden: hide }),
      hide ? t.hiddenDone : t.shownDone,
      () => api('PATCH', `/comments/${comment.id}`, { hidden: !hide }),
    );
  return (
    <li className={comment.hidden ? 'comment concealed' : 'comment'}>
      <Face name={name} />
      <div>
        <p className="comment-head">
          <strong>{name}</strong>
          {comment.author.is_creator && <span className="tag">{comments.creator}</span>}
          <small>
            <time dateTime={comment.created_at}>{day(comment.created_at)}</time>
            {comment.edited && ` · ${comments.edited}`}
          </small>
        </p>
        <small>
          {t.on} <a href={`${data.creator.url}/beitrag/${post.slug}`}>{title}</a>
        </small>
        {comment.hidden && <small className="comment-note">{comments.hidden}</small>}
        <p className="comment-text">{comment.body}</p>
        <div className="comment-tools">
          {!comment.hidden && (
            <button
              type="button"
              className="btn small"
              aria-label={comments.replyTo(name)}
              aria-expanded={replying}
              onClick={() => setReplying(!replying)}
            >
              {t.reply}
            </button>
          )}
          {!comment.author.is_creator && (
            <button
              type="button"
              className="btn small quiet"
              aria-label={(comment.hidden ? t.showName : t.hideName)(name)}
              onClick={() => conceal(!comment.hidden)}
            >
              {comment.hidden ? t.show : t.hide}
            </button>
          )}
        </div>
        {replying && (
          <Composer
            label={comments.replyTo(name)}
            action={t.reply}
            autoFocus
            onSend={async (body) => {
              await api('POST', `/posts/${post.id}/comments`, { body, parent_id: comment.id });
              setReplying(false);
              say(t.sent);
              refresh();
            }}
            onCancel={() => setReplying(false)}
          />
        )}
      </div>
    </li>
  );
}
