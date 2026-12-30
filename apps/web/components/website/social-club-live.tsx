'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import {
  moderates,
  withQuery,
  type CommunityViewer,
  type Forum,
  type ForumComment,
  type ForumList,
  type ForumThread,
} from '@/lib/community';
import type { Page } from '@/lib/types';
import { errorText } from '@/messages';
import { Dialog } from '../dialog';
import { ForumSubscriptions } from '../forum/alerts';
import { ForumComments } from '../forum/comments';
import { MemberName } from '../forum/member';
import { NewThread } from '../forum/new-thread';
import { BanNote } from '../forum/overview';
import { Marks, Time, ZONE } from '../forum/parts';
import { ForumSymbol } from '../forum/symbol';
import { ThreadContent } from '../forum/thread';
import { SeenNotices, ThreadBody } from '../forum/thread-tools';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { clubAccess, clubCopy, clubLinks, type ClubProps } from './social-club-model';
import styles from './social-club.module.css';

type LinkSet = ReturnType<typeof clubLinks>;
type Sort = 'new' | 'hot' | 'top';

/** Der Pfad gehört zum React-Key. Wechsel von Rolle, Forum oder Sortierung verwerfen alte Anfragen. */
function useResource<T>(path: string) {
  const t = useMessages();
  const copy = clubCopy[useLocale()];
  const [value, setValue] = useState<T>();
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api<T>('GET', path, undefined, undefined, false, signal).then(
      (next) => {
        if (!signal.aborted) setValue(next);
      },
      (error) => {
        if (!signal.aborted) setFailure(error instanceof ApiError ? error.code : 'internal_error');
      },
    );
    return () => controller.abort();
  }, [path, attempt]);
  const waiting = failure ? (
    <div className={styles.row} role="alert">
      {errorText(t, failure)}
      <button
        type="button"
        className="btn"
        onClick={() => {
          setFailure('');
          retry((n) => n + 1);
        }}
      >
        {t.crash.retry}
      </button>
    </div>
  ) : (
    <p role="status">{copy.loading}</p>
  );
  return { value, waiting };
}

export default function LiveClub(props: ClubProps) {
  const [message, say] = useState('');
  const [revision, update] = useState(0);
  const [sort, setSort] = useState<Sort>('new');
  return (
    <>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <Board
        key={revision}
        {...props}
        sort={sort}
        setSort={setSort}
        refresh={(notice = '') => {
          say(notice);
          update((n) => n + 1);
        }}
      />
    </>
  );
}

type BoardProps = ClubProps & {
  sort: Sort;
  setSort: (sort: Sort) => void;
  refresh: (message?: string) => void;
};

function Board(props: BoardProps) {
  const { board, handle, refresh, sort, setSort } = props;
  const t = useMessages();
  const f = t.forum;
  const locale = useLocale();
  const copy = clubCopy[locale];
  const [compose, setCompose] = useState(false);
  const { value, waiting } = useResource<ForumList>(`/creators/${encodeURIComponent(handle)}/forums`);
  if (!value) return waiting;
  const { items, viewer } = value;
  const source = items.find((item) => item.kind === 'forum' && 'board:' + item.id === board.key);
  if (!source) return <p>{f.gate.closed}</p>;
  const links = clubLinks(props);
  const access = clubAccess(board, source, viewer);
  const forum = { ...source, can_thread: access.write, can_comment: access.comment };
  const rules = forum.rules && (
    <details className="forum-rules">
      <summary>{f.rules}</summary>
      <p>{forum.rules}</p>
    </details>
  );
  return (
    <>
      <header className={styles.heading}>
        <h2>
          <a href={links.base}>
            <ForumSymbol value={forum.icon} />
            {forum.name}
          </a>
        </h2>
        <div className={styles.row}>
          {access.read && viewer.user_id && <ForumSubscriptions forum={forum} />}
          {moderates(viewer) && (
            <a className="btn small" href={links.forum + '/moderation'}>
              <Icon name="shield" size={17} />
              {f.moderation.title}
            </a>
          )}
        </div>
      </header>
      <BanNote viewer={viewer} t={t} locale={locale} />
      {!access.read ? (
        <div className={styles.row}>
          <Icon name="lock" size={18} />
          <a href={links.base}>{f.gate.read}</a>
          {!viewer.user_id && <a href={links.enter()}>{t.site.signIn}</a>}
        </div>
      ) : (
        <>
          {forum.description && <p className={styles.description}>{forum.description}</p>}
          {rules}
          {access.write ? (
            <button className={styles.start} type="button" onClick={() => setCompose(true)}>
              <Icon name="writing" size={20} />
              {copy.start}
              <span>
                <Icon name="art" size={19} />
                <Icon name="poll" size={19} />
              </span>
            </button>
          ) : !viewer.user_id ? (
            <a className={styles.start} href={links.enter('/neu')}>
              <Icon name="writing" size={20} />
              {t.site.signIn} · {f.write}
            </a>
          ) : !viewer.ban && forum.offers.thread ? (
            <a className={styles.row} href={links.base}>
              <Icon name="lock" size={17} />
              {f.gate.thread}
            </a>
          ) : null}
          {compose && access.write && (
            <Dialog title={f.write} onClose={() => setCompose(false)} style={{ width: 'min(620px, 94vw)' }}>
              {rules}
              <NewThread
                forum={forum}
                home={links.forum}
                needsName={viewer.needs_name}
                posts={[]}
                onCreated={(thread) => {
                  setSort('new');
                  refresh(thread.status === 'visible' ? copy.posted : f.waits);
                }}
                onCancel={() => setCompose(false)}
              />
            </Dialog>
          )}
          <div className={styles.heading}>
            <div className={styles.sort} role="group" aria-label={f.sort}>
              {(['new', 'hot', 'top'] as const).map((key) => (
                <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>
                  {f.sorts[key]}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={copy.refresh}
              title={copy.refresh}
              onClick={() => refresh()}
            >
              <Icon name="repeat" size={19} />
            </button>
          </div>
          <Threads
            key={sort}
            sort={sort}
            forum={forum}
            viewer={viewer}
            forums={items}
            links={links}
            handle={handle}
            refresh={refresh}
          />
        </>
      )}
    </>
  );
}

type Context = {
  forum: Forum;
  viewer: CommunityViewer;
  forums: Forum[];
  links: LinkSet;
  handle: string;
  refresh: BoardProps['refresh'];
};

function Threads({ sort, ...context }: Context & { sort: Sort }) {
  const f = useMessages().forum;
  const { forum } = context;
  const path = (cursor?: string) =>
    withQuery(`/forums/${forum.id}/threads`, { view: 'wall', limit: '10', sort, cursor });
  const { value, waiting } = useResource<Page<ForumThread>>(path());
  const [more, setMore] = useState<Page<ForumThread>>();
  const [opened, open] = useState<string>();
  const { run, pending, error } = useAction();
  const page = more ?? value;
  if (!page) return waiting;
  const threads = page.items.filter((item) => item.forum.id === forum.id && item.status === 'visible');
  return (
    <>
      {!threads.length && (
        <div className={styles.empty}>
          <Icon name="chat" />
          <strong>{f.empty}</strong>
          {forum.can_thread && <p>{f.invite}</p>}
        </div>
      )}
      {threads.map((thread) =>
        thread.locked ? (
          <a key={thread.id} href={context.links.base} className={styles.preview}>
            {thread.title}
            <Icon name="lock" size={18} />
          </a>
        ) : (
          <Topic
            key={thread.id}
            {...context}
            thread={thread}
            expanded={opened === thread.id}
            toggle={() => open(thread.id === opened ? undefined : thread.id)}
          />
        ),
      )}
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      {page.next_cursor && (
        <button
          className="btn"
          type="button"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const next = await api<Page<ForumThread>>('GET', path(page.next_cursor!));
              const known = new Set(page.items.map((item) => item.id));
              setMore({
                ...next,
                items: [...page.items, ...next.items.filter((item) => !known.has(item.id))],
              });
            })
          }
        >
          {f.older}
        </button>
      )}
    </>
  );
}

function Topic({
  thread,
  expanded,
  toggle,
  handle,
  forum,
  forums,
  viewer,
  links,
  refresh,
}: Context & { thread: ForumThread; expanded: boolean; toggle: () => void }) {
  const t = useMessages();
  const f = t.forum;
  const locale = useLocale();
  const [count, setCount] = useState(thread.comment_count);
  const address = {
    base: links.base + '/' + thread.slug,
    report: links.report(thread.slug),
    signIn: viewer.user_id ? null : links.enter('/' + thread.slug),
  };
  const shared = { thread, viewer, handle, forum, ...address };
  return (
    <article className={styles.topic} aria-label={thread.title}>
      <header className={styles.meta}>
        {thread.author && <MemberName author={thread.author} handle={handle} signedIn={!!viewer.user_id} />}
        <a href={address.base}>
          <Time at={thread.created_at} locale={locale} />
        </a>
        {thread.edited && <small>{t.comments.edited}</small>}
        <Marks thread={thread} t={t} />
      </header>
      {!thread.poll && (
        <h3>
          <a href={address.base}>{thread.title}</a>
        </h3>
      )}
      <ThreadBody {...shared} forums={forums} onChanged={refresh}>
        <ThreadContent
          t={t}
          thread={thread}
          artist={thread.author?.name || forum.name}
          signIn={address.signIn}
          canVote={forum.can_comment}
          postHref={links.post}
        />
      </ThreadBody>
      <div className={styles.heading}>
        {thread.round ? (
          <a className={styles.row} href={address.base}>
            <Icon name="help" size={17} />
            {f.round.questions(thread.round.question_count)}
          </a>
        ) : (
          <button className={styles.row} type="button" aria-expanded={expanded} onClick={toggle}>
            <Icon name="chat" size={17} />
            {expanded
              ? f.fold
              : count || !forum.can_comment || thread.closed
                ? f.answers(count)
                : t.comments.reply}
          </button>
        )}
        <a className={styles.row} href={address.base}>
          {f.wholeThread}
          <Icon name="external" size={16} />
        </a>
      </div>
      {expanded && !thread.round && <Replies {...shared} onCountChange={setCount} />}
    </article>
  );
}

function Replies(
  props: Pick<
    React.ComponentProps<typeof ForumComments>,
    'thread' | 'viewer' | 'handle' | 'forum' | 'base' | 'signIn' | 'report' | 'onCountChange'
  >,
) {
  const { value, waiting } = useResource<Page<ForumComment>>(`/threads/${props.thread.id}/comments`);
  if (!value) return waiting;
  return (
    <>
      {props.viewer.unread_notices > 0 && <SeenNotices threadId={props.thread.id} />}
      <ForumComments {...props} first={value} zone={ZONE} sort="best" filter="all" wall />
    </>
  );
}
