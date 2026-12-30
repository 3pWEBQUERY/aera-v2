'use client';
import type { TextBlock } from '@aera/core/rich-text';
import { THREAD_TITLE_MAX } from '@aera/core/forum';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import { moderates, type CommunityViewer, type Forum, type ForumThread } from '@/lib/community';
import type { Poll } from '@/lib/types';
import { Menu } from '../area/menu';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { PollBox } from '../post-media';
import { RichText } from '../rich-text';
import { useAction } from '../use-action';
import { FlairDialog, FlairField, hasMemberFlairs } from './flair';
import { BanDialog, ReasonDialog, ReportEntry } from './report';
import { useSaid } from './said';
import { ForumText } from './text';
import { Votes } from './votes';

/** Wer das Thema öffnet, hat die Mitteilungen dazu gesehen. */
export function SeenNotices({ threadId }: { threadId: string }) {
  useEffect(() => {
    void api('POST', '/community-notices/read', { thread_id: threadId }).catch(() => {});
  }, [threadId]);
  return null;
}

/** Umfrage eines Themas. Die Frage ist der Titel. */
export function ThreadPoll({
  thread,
  signIn,
  canVote,
}: {
  thread: ForumThread;
  signIn: string | null;
  canVote: boolean;
}) {
  const t = useMessages();
  const poll = thread.poll!;
  if (!canVote || thread.closed || thread.status !== 'visible')
    return (
      <section className="offer poll">
        <h2>{thread.title}</h2>
        <ul>
          {poll.options.map((option) => (
            <li key={option.id}>
              <span>
                {option.label}
                {poll.my_option_ids.includes(option.id) && <Icon name="ok" size={15} />}
              </span>
              {option.votes !== null && <span>{t.site.votes(option.votes)}</span>}
            </li>
          ))}
        </ul>
        {thread.closed || (poll.closes_at && new Date(poll.closes_at) <= new Date()) ? (
          <p className="sub">{t.site.pollClosed}</p>
        ) : signIn ? (
          <a href={signIn}>{t.site.voteSignIn}</a>
        ) : null}
      </section>
    );
  return (
    <PollBox
      postId={thread.id}
      poll={{ ...poll, question: thread.title }}
      signIn={signIn}
      send={async (option_ids) => {
        const next = await api<ForumThread>('PUT', `/threads/${thread.id}/poll-vote`, { option_ids });
        return { ...next.poll!, question: next.title } satisfies Poll;
      }}
    />
  );
}

type Ask = 'edit' | 'move' | 'delete' | 'remove' | 'report' | 'ban' | 'flair';

/** Text eines Themas samt allem, was sich damit machen lässt. */
export function ThreadBody({
  thread,
  forum,
  forums,
  viewer,
  handle,
  signIn,
  report,
  onChanged,
  children,
}: {
  thread: ForumThread;
  forum: Forum;
  /** Alle Foren zum Verschieben. */
  forums: Pick<Forum, 'id' | 'name' | 'slug'>[];
  viewer: CommunityViewer;
  handle: string;
  signIn: string | null;
  report: string;
  /** Bei clientseitig geladenen Listen ersetzt der Aufrufer das geänderte Thema. */
  onChanged?: (message: string) => void;
  children?: React.ReactNode;
}) {
  const t = useMessages();
  const f = t.forum;
  const router = useRouter();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [follow, setFollow] = useState({ saved: thread.saved, following: thread.following });
  const [toast, setSaid] = useSaid();
  const { run, pending, error } = useAction();
  const moderator = moderates(viewer);
  const base = `/threads/${thread.id}`;
  const close = () => setAsk(null);
  const changed = (message = f.done) => {
    if (onChanged) return onChanged(message);
    setSaid(message);
    router.refresh();
  };
  const change = (data: object) =>
    run('change', async () => {
      await api('PATCH', base, data);
      changed();
    });
  const keep = (next: Partial<typeof follow>) =>
    run('keep', async () => {
      await api('PUT', `${base}/subscription`, next);
      setFollow({ ...follow, ...next });
    });
  const decide = async (action: 'approve' | 'remove', reason?: string) => {
    await api('POST', `/creators/${handle}/moderation/decisions`, {
      action,
      thread_ids: [thread.id],
      reason,
    });
    changed();
  };
  const item = (icon: React.ComponentProps<typeof Icon>['name'], label: string, act: () => void) => (
    <button type="button" key={label} onClick={act}>
      <Icon name={icon} size={18} />
      {label}
    </button>
  );
  const canEdit = thread.mine && forum.can_thread && (!thread.closed || moderator);
  const other = !thread.mine && thread.author?.role === 'member';
  const actions = [
    canEdit && item('edit', t.comments.edit, () => setAsk('edit')),
    moderator && item('pin', thread.pinned ? f.unpin : f.pin, () => void change({ pinned: !thread.pinned })),
    moderator &&
      item('lock', thread.closed ? f.open : f.close, () => void change({ closed: !thread.closed })),
    moderator &&
      item(
        'info',
        thread.announcement ? f.unannounce : f.announce,
        () => void change({ announcement: !thread.announcement }),
      ),
    moderator && forums.length > 1 && item('external', f.move, () => setAsk('move')),
    moderator &&
      thread.status !== 'visible' &&
      item('ok', f.approve, () => void run('ok', () => decide('approve'))),
    moderator &&
      !thread.mine &&
      thread.status !== 'removed' &&
      item('trash', f.remove, () => setAsk('remove')),
    moderator && other && item('shield', f.moderation.restrict, () => setAsk('ban')),
    moderator &&
      thread.author &&
      hasMemberFlairs(forum) &&
      item('community', f.memberFlair, () => setAsk('flair')),
    thread.mine && item('trash', t.comments.remove, () => setAsk('delete')),
    viewer.user_id && !thread.mine && item('info', t.report.link, () => setAsk('report')),
  ].filter(Boolean);

  return (
    <>
      {ask === 'edit' ? (
        <EditThread
          thread={thread}
          forum={forum}
          onDone={(waits) => {
            close();
            changed(waits ? f.waits : t.account.saved);
          }}
          onCancel={close}
        />
      ) : (
        <>
          {thread.blocks && <RichText blocks={thread.blocks} />}
          {children}
        </>
      )}
      <div className="comment-tools thread-tools">
        {thread.status === 'visible' && (
          <Votes
            target={{ thread_id: thread.id }}
            name={thread.title}
            score={thread.score ?? 0}
            vote={thread.vote}
            can={forum.can_comment && !thread.mine}
            signIn={viewer.user_id ? null : signIn}
          />
        )}
        {viewer.user_id && (
          <>
            <button
              type="button"
              className="btn small quiet"
              aria-pressed={follow.following}
              onClick={() => keep({ following: !follow.following })}
            >
              <Icon name="bell" size={16} />
              {follow.following ? f.following : f.follow}
            </button>
            <button
              type="button"
              className="btn small quiet"
              aria-pressed={follow.saved}
              onClick={() => keep({ saved: !follow.saved })}
            >
              <Icon name="bookmark" size={16} />
              {follow.saved ? f.saved : f.save}
            </button>
          </>
        )}
        {actions.length > 0 && (
          <Menu className="icon-btn" label={f.more} button={<Icon name="dots" size={18} />}>
            {actions}
          </Menu>
        )}
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      {ask === 'delete' && (
        <Confirm
          title={f.deleteTitle}
          text={thread.round?.paid_open_count ? `${f.deleteText} ${f.round.deleteNote}` : f.deleteText}
          action={t.comments.remove}
          pending={pending !== null}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', base);
              if (onChanged) onChanged(f.done);
              else location.assign(`../${forum.slug}`);
            })
          }
          onClose={close}
        />
      )}
      {ask === 'move' && (
        <MoveThread
          forums={forums.filter(({ id }) => id !== forum.id)}
          onMove={async (target) => {
            await api('PATCH', base, { forum_id: target.id });
            if (onChanged) onChanged(f.done);
            else location.assign(`../${target.slug}/${thread.slug}`);
          }}
          onClose={close}
        />
      )}
      {ask === 'remove' && (
        <ReasonDialog
          title={f.removeTitle}
          text={f.removeText}
          action={f.remove}
          danger
          required
          onSend={(reason) => decide('remove', reason)}
          onClose={close}
        />
      )}
      {ask === 'report' && (
        <ReportEntry
          target={{ thread_id: thread.id }}
          illegal={report}
          onDone={() => setSaid(f.report.done)}
          onClose={close}
        />
      )}
      {ask === 'ban' && thread.author && (
        <BanDialog handle={handle} person={thread.author} onDone={() => setSaid(f.done)} onClose={close} />
      )}
      {ask === 'flair' && thread.author && (
        <FlairDialog forum={forum} person={thread.author} onDone={() => changed()} onClose={close} />
      )}
      {toast}
    </>
  );
}

function MoveThread({
  forums,
  onMove,
  onClose,
}: {
  forums: Pick<Forum, 'id' | 'name' | 'slug'>[];
  onMove: (target: Pick<Forum, 'id' | 'name' | 'slug'>) => Promise<void>;
  onClose: () => void;
}) {
  const t = useMessages();
  const [id, setId] = useState(forums[0]!.id);
  const { run, pending, error } = useAction();
  return (
    <Dialog title={t.forum.move} onClose={onClose}>
      <div className="field">
        <label htmlFor="move-to">{t.forum.moveTo}</label>
        <select id="move-to" value={id} onChange={({ target }) => setId(target.value)}>
          {forums.map((forum) => (
            <option key={forum.id} value={forum.id}>
              {forum.name}
            </option>
          ))}
        </select>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.area.cancel}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() => run('move', () => onMove(forums.find((forum) => forum.id === id)!))}
        >
          {t.forum.move}
        </button>
      </div>
    </Dialog>
  );
}

function EditThread({
  thread,
  forum,
  onDone,
  onCancel,
}: {
  thread: ForumThread;
  forum: Forum;
  onDone: (waits: boolean) => void;
  onCancel: () => void;
}) {
  const t = useMessages();
  const f = t.forum;
  const [title, setTitle] = useState(thread.title);
  const [flair, setFlair] = useState(thread.flair?.id ?? null);
  const [blocks, setBlocks] = useState<TextBlock[]>(thread.blocks ?? []);
  const id = useId();
  const [missing, setMissing] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        setMissing(!title.trim());
        if (!title.trim()) return document.getElementById(id)?.focus();
        void run('save', async () => {
          const next = await api<ForumThread>('PATCH', `/threads/${thread.id}`, {
            title: title.trim(),
            flair_id: flair,
            ...(thread.type !== 'post' && { blocks }),
          });
          onDone(next.status === 'pending');
        });
      }}
    >
      <div className="field">
        <label htmlFor={id}>{f.form.title}</label>
        <input
          id={id}
          maxLength={THREAD_TITLE_MAX}
          value={title}
          aria-invalid={missing}
          aria-describedby={id + '-error'}
          onChange={({ target }) => setTitle(target.value)}
        />
      </div>
      <FlairField forum={forum} value={flair} onChange={setFlair} />
      {thread.type !== 'post' && (
        <ForumText
          id={id + '-text'}
          label={f.form.text}
          value={thread.blocks ?? []}
          forumId={forum.id}
          describedBy={id + '-error'}
          onChange={setBlocks}
        />
      )}
      <p className="err" role="alert" id={id + '-error'}>
        {missing ? f.form.titleMissing : error}
      </p>
      <div className="actions">
        <button type="button" className="btn small quiet" onClick={onCancel}>
          {t.comments.cancel}
        </button>
        <button className="bbtn" aria-disabled={pending !== null}>
          {t.comments.save}
        </button>
      </div>
    </form>
  );
}
