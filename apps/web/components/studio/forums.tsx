'use client';
import Link from 'next/link';
import { FORUMS_MAX, type ForumKind } from '@aera/core/forum';
import { api } from '@/lib/api';
import type { ForumSettings } from '@/lib/community';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

/** Texte im Studio. Kanäle weichen nur dort ab, wo etwas anders heisst. */
export function useForumTexts(kind: ForumKind) {
  const { forumStudio, chatStudio } = useMessages();
  return kind === 'chat' ? { ...forumStudio, ...chatStudio } : forumStudio;
}

/** Alle Foren oder alle Kanäle mit Reihenfolge und dem Weg zur Moderation. */
export function Forums({
  kind = 'forum',
  forums,
  pending,
  reported,
}: {
  kind?: ForumKind;
  forums: ForumSettings[];
  pending: boolean;
  reported: boolean;
}) {
  const t = useMessages();
  const f = useForumTexts(kind);
  const { data, act } = useArea();
  const site = `${data.creator.url}/${kind}`;
  const moderation = `${data.creator.url}/forum/moderation`;
  const area = `/studio/${kind}`;
  /** Das Team moderiert, eingestellt wird vom Inhaber. */
  const own = !data.user.team;
  const live = data.creator.status === 'published';
  const move = (from: number, step: 1 | -1) => {
    const ids = forums.map(({ id }) => id);
    ids.splice(from + step, 0, ...ids.splice(from, 1));
    return act(() => api('PUT', '/forums/order', { forum_ids: ids }), t.area.saved);
  };
  const add = (
    <Link className="btn" href={`${area}/neu`}>
      <Icon name="plus" size={18} />
      {f.add}
    </Link>
  );
  return (
    <Shell view={kind}>
      {forums.length > 0 && (
        <>
          <FeatureOff feature="forum" />
          <div className="actions start">
            {own && forums.length < FORUMS_MAX && add}
            {kind === 'forum' && (
              <Link className="btn" href="/studio/forum/auswertung">
                <Icon name="poll" size={18} />
                {t.forumStudio.stats.title}
              </Link>
            )}
            {live && (
              <a className="btn" href={moderation}>
                <Icon name="shield" size={18} />
                {t.forum.moderation.title}
              </a>
            )}
          </div>
        </>
      )}
      {(pending || reported) && (
        <p className="notice">
          {pending ? f.waiting : f.reported}{' '}
          <a href={moderation + (pending ? '' : '?ansicht=gemeldet')}>{f.look}</a>
        </p>
      )}
      <section className="panel spill" aria-label={t.studio[kind]}>
        {forums.length ? (
          <ul>
            {forums.map((forum, i) => (
              <li className="post-row forum-row" key={forum.id}>
                <Link className="post-open" href={own ? `${area}/${forum.id}` : `${site}/${forum.slug}`}>
                  <span className="art" aria-hidden="true">
                    {forum.icon ?? <Icon name={kind === 'chat' ? 'chat' : 'community'} size={22} />}
                  </span>
                  <span className="post-info">
                    <strong>{forum.name}</strong>
                    <small>
                      {f.readers(forum.access.filter((r) => r.action === 'read').map((r) => r.kind))}
                    </small>
                  </span>
                </Link>
                {own && forums.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={f.up(forum.name)}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <Icon name="up" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={f.down(forum.name)}
                      disabled={i === forums.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <Icon name="down" size={18} />
                    </button>
                  </>
                )}
                {live && (
                  <a className="icon-btn" href={`${site}/${forum.slug}`} aria-label={f.view(forum.name)}>
                    <Icon name="external" size={18} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{f.none}</p>
            {own && add}
          </div>
        )}
      </section>
    </Shell>
  );
}
