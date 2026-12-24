'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { COMMENT_VIEWS, type CommentsView, type CommunityBan } from '@/lib/community';
import type { Page, StudioComment } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { CommentMedia, Composer, Reactions, RemoveComment } from '../comments';
import { Bans } from '../forum/moderation';
import { BanDialog } from '../forum/report';
import { SeenComments } from '../fan-notices';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Face, useDay } from './member-parts';
import { Shell } from './shell';

const PATH = '/studio/kommentare';
const pathOf = (view: CommentsView, cursor?: string) => {
  const filter = COMMENT_VIEWS.find(([key]) => key === view)![1];
  const query = new URLSearchParams({ ...(filter && { filter }), ...(cursor && { cursor }) });
  return query.size ? `${PATH}?${query}` : PATH;
};

/** Kommentare aller Beiträge an einem Ort (I-7, ST-9), der neuste zuerst, und wer hier nicht mehr schreiben darf. */
export function StudioComments({
  view,
  items,
  bans,
  older,
  paged,
}: {
  view: CommentsView;
  items: StudioComment[];
  /** Nur in der Ansicht dazu. */
  bans: Page<CommunityBan> | null;
  older: string | null;
  paged: boolean;
}) {
  const t = useMessages().moderation;
  const { creator } = useArea().data;
  return (
    <Shell view="comments">
      {(view === 'all' || view === 'open') && !paged && <SeenComments />}
      <nav className="segments self-start" aria-label={t.filter}>
        {COMMENT_VIEWS.map(([key]) => (
          <Link key={key} href={pathOf(key)} aria-current={view === key ? 'page' : undefined}>
            {t[key]}
          </Link>
        ))}
      </nav>
      {bans ? (
        <Bans first={bans} handle={creator.handle} />
      ) : items.length ? (
        <ul className="panel moderation">
          {items.map((item) => (
            <Entry key={item.comment.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="panel nothing">
          {{ all: t.none, open: t.noneOpen, hidden: t.noneHidden, bans: '' }[view]}
        </p>
      )}
      {(paged || older) && (
        <nav className="actions" aria-label={t.older}>
          {paged && (
            <Link className="btn" href={pathOf(view)}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={pathOf(view, older)}>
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
  const [ask, setAsk] = useState<'remove' | 'ban' | null>(null);
  const { author, hidden, pinned } = comment;
  const name = author.name || comments.unnamed;
  const title = post.title || area.untitled;
  const patch = (data: object) => () => api('PATCH', `/comments/${comment.id}`, data);
  const allow = (enabled: boolean) => () => api('PATCH', `/posts/${post.id}/comments`, { enabled });
  return (
    <li className={hidden ? 'comment concealed' : 'comment'}>
      <Face name={name} image={author.avatar} />
      <div>
        <p className="comment-head">
          <strong>{name}</strong>
          {author.is_creator && <span className="tag">{comments.creator}</span>}
          <small>
            <time dateTime={comment.created_at}>{day(comment.created_at)}</time>
            {comment.edited && ` · ${comments.edited}`}
          </small>
        </p>
        <small>
          {t.on} <a href={`${data.creator.url}/beitrag/${post.slug}#kommentare`}>{title}</a>
          {!post.comments_enabled && ` · ${t.off}`}
        </small>
        {pinned && (
          <small className="comment-note">
            <Icon name="pin" size={14} /> {comments.pinned}
          </small>
        )}
        {hidden && <small className="comment-note">{comments.hidden}</small>}
        {(comment.body || comment.reply_to) && (
          <p className="comment-text">
            {comment.reply_to && (
              <span className="mention">@{comment.reply_to.name || comments.unnamed} </span>
            )}
            {comment.body}
          </p>
        )}
        <CommentMedia comment={comment} name={name} />
        <div className="comment-tools">
          <Reactions
            path={`/comments/${comment.id}`}
            initial={comment.reactions}
            picker={comments.react(name)}
            signIn={null}
          />
          {!hidden && post.comments_enabled && (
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
          {!author.is_creator && (
            <button
              type="button"
              className="btn small quiet"
              aria-label={(hidden ? t.showName : t.hideName)(name)}
              onClick={() =>
                act(patch({ hidden: !hidden }), hidden ? t.shownDone : t.hiddenDone, patch({ hidden }))
              }
            >
              {hidden ? t.show : t.hide}
            </button>
          )}
          <Menu className="icon-btn" label={comments.more(name)} button={<Icon name="dots" size={18} />}>
            {!comment.parent_id && !hidden && (
              <button
                type="button"
                onClick={() => act(patch({ pinned: !pinned }), pinned ? t.unpinnedDone : t.pinnedDone)}
              >
                <Icon name="pin" size={18} />
                {pinned ? comments.unpin : comments.pin}
              </button>
            )}
            <button type="button" onClick={() => setAsk('remove')}>
              <Icon name="trash" size={18} />
              {comments.remove}
            </button>
            {!author.is_creator && (
              <button type="button" onClick={() => setAsk('ban')}>
                <Icon name="lock" size={18} />
                {comments.ban}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                act(
                  allow(!post.comments_enabled),
                  post.comments_enabled ? t.offDone : t.onDone,
                  allow(post.comments_enabled),
                )
              }
            >
              <Icon name="chat" size={18} />
              {post.comments_enabled ? comments.turnOff : comments.turnOn}
            </button>
          </Menu>
        </div>
        {replying && (
          <Composer
            label={comments.replyTo(name)}
            action={t.reply}
            postId={post.id}
            autoFocus
            onSend={async (draft) => {
              await api('POST', `/posts/${post.id}/comments`, { ...draft, parent_id: comment.id });
              setReplying(false);
              say(t.sent);
              refresh();
            }}
            onCancel={() => setReplying(false)}
          />
        )}
        {ask === 'remove' && (
          <RemoveComment
            onRemove={async () => {
              await api('DELETE', `/comments/${comment.id}`);
              say(comments.removed);
              refresh();
            }}
            onClose={() => setAsk(null)}
          />
        )}
        {ask === 'ban' && (
          <BanDialog
            handle={data.creator.handle}
            person={{ user_id: author.user_id, name }}
            text={comments.banText}
            onDone={() => say(comments.banned(name))}
            onClose={() => setAsk(null)}
          />
        )}
      </div>
    </li>
  );
}
