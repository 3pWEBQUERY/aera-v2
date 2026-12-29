'use client';
import Link from 'next/link';
import { useState } from 'react';
import { THREAD_TITLE_MAX, FORUM_TEXT_MAX } from '@aera/core/forum';
import { FormSheet } from '../area/sheet';
import { useAction } from '../use-action';
import { FORUMS_MAX, type ForumKind } from '@aera/core/forum';
import { api } from '@/lib/api';
import type { ForumSettings } from '@/lib/community';
import { useArea } from '../area/area';
import { RoomIcon } from '../chat/room-icon';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { ForumSymbol } from '../forum/symbol';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

import { ForumForm, useForumTexts } from './forum-form';
/** Alle Foren oder alle Kanäle mit Reihenfolge und dem Weg zur Moderation. */
export function Forums({
  kind = 'forum',
  forums,
  pending,
  reported,
  create = false,
}: {
  kind?: ForumKind;
  forums: ForumSettings[];
  pending: boolean;
  reported: boolean;
  create?: boolean;
}) {
  const t = useMessages();
  const f = useForumTexts(kind);
  const { data, act } = useArea();
  const [adding, setAdding] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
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
    <button type="button" className="btn" onClick={() => setAdding(true)}>
      <Icon name="plus" size={18} />
      {f.add}
    </button>
  );
  return (
    <Shell
      overlay={
        own &&
        forums.length < FORUMS_MAX &&
        (create || adding) && <ForumForm kind={kind} onClose={create ? undefined : () => setAdding(false)} />
      }
      view={kind}
    >
      {forums.length > 0 && (
        <>
          <FeatureOff feature="forum" />
          <div className="actions start">
            {own && forums.length < FORUMS_MAX && add}
            {kind === 'forum' && live && (
              <>
                {own && (
                  <button type="button" className="btn" onClick={() => setAnnouncing(true)}>
                    <Icon name="bell" size={18} />
                    {t.forum.inbox.makeNews}
                  </button>
                )}
                <Link className="btn" href="/studio/forum/meldungen">
                  <Icon name="shield" size={18} />
                  {t.forum.inbox.reports}
                  {reported && <span className="tag">{t.forum.notices.fresh}</span>}
                </Link>
              </>
            )}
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
      {announcing && <Announcement forums={forums} onClose={() => setAnnouncing(false)} />}
      {pending && (
        <p className="notice">
          {f.waiting} <a href={moderation}>{f.look}</a>
        </p>
      )}
      {reported && (
        <p className="notice">
          {f.reported}{' '}
          {kind === 'forum' ? (
            <Link href="/studio/forum/meldungen">{f.look}</Link>
          ) : (
            <a href={moderation + '?ansicht=gemeldet'}>{f.look}</a>
          )}
        </p>
      )}
      <section className="panel spill" aria-label={t.studio[kind]}>
        {forums.length ? (
          <ul>
            {forums.map((forum, i) => (
              <li className="post-row forum-row" key={forum.id}>
                <Link className="post-open" href={own ? `${area}/${forum.id}` : `${site}/${forum.slug}`}>
                  <span className="art" aria-hidden="true">
                    {kind === 'chat' ? (
                      <RoomIcon icon={forum.icon} size={22} />
                    ) : (
                      <ForumSymbol value={forum.icon} />
                    )}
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

function Announcement({ forums, onClose }: { forums: ForumSettings[]; onClose: () => void }) {
  const { forum: f, forumStudio } = useMessages();
  const { run, error, pending } = useAction();
  const { say, data } = useArea();
  const [selected, setSelected] = useState(forums[0]!.id);
  const [missing, setMissing] = useState(false);
  const forum = forums.find((row) => row.id === selected)!;
  const send = (form: FormData) => {
    const title = String(form.get('title') ?? '').trim();
    const text = String(form.get('text') ?? '').trim();
    if (!title) {
      setMissing(true);
      document.getElementById('news-title')?.focus();
      return;
    }
    void run('publish', async () => {
      await api('POST', '/forums/' + forum.id + '/threads', {
        type: 'text',
        title,
        announcement: true,
        blocks: text ? [{ kind: 'paragraph', content: { text } }] : [],
      });
      say(data.creator.name + ' · ' + title);
      onClose();
    });
  };
  return (
    <FormSheet
      title={f.inbox.makeNews}
      action={f.form.send}
      onSubmit={send}
      onClose={onClose}
      error={error}
      pending={pending !== null}
    >
      <p className="notice">{f.inbox.audience}</p>
      <div className="field">
        <label htmlFor="news-forum">{forumStudio.stats.which}</label>
        <select id="news-forum" value={selected} onChange={(e) => setSelected(e.target.value)}>
          {forums.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
        <small>
          {forumStudio.readers(
            forum.access.filter((rule) => rule.action === 'read').map((rule) => rule.kind),
          )}
        </small>
        {forum.titles_public && <p className="sub">{f.form.titlesPublic}</p>}
      </div>
      <div className="field">
        <label htmlFor="news-title">{f.form.title}</label>
        <input
          id="news-title"
          name="title"
          maxLength={THREAD_TITLE_MAX}
          aria-invalid={missing}
          onChange={() => setMissing(false)}
        />
        {missing && (
          <p className="err" role="alert">
            {f.form.titleMissing}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor="news-text">{f.form.text}</label>
        <textarea
          id="news-text"
          name="text"
          rows={9}
          maxLength={FORUM_TEXT_MAX}
          placeholder={f.form.textHint}
        />
      </div>
    </FormSheet>
  );
}
