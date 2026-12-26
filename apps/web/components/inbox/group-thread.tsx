'use client';
import { MESSAGE_MAX, MESSAGE_REACTIONS, GROUP_SIZE } from '@aera/core/inbox';
import { toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { inboxPath, type Group, type GroupPost } from '@/lib/inbox';
import { announce, isLive, useRealtime } from '@/lib/realtime';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Attachments } from './attachments';
import { GroupEditor } from './group-editor';
import { Face, useDay } from './inbox';
import { SecureFile, SecureWriter } from './secure-files';
import { useGroupSecurity } from './group-security';
import type { SecretFile } from '@aera/core/group-seal';

type Panel = 'info' | 'edit' | 'invite' | 'message' | 'correct' | 'delete' | 'leave' | 'end' | 'remove';

export function GroupThread({ initial, zone }: { initial: Group; zone: string }) {
  const { inbox: t, area, comments } = useMessages();
  const g = t.groups;
  const day = useDay(zone);
  const router = useRouter();
  const back = inboxPath[initial.admin ? 'creator' : 'fan'];
  const path = '/inbox/groups/' + initial.id;
  const [data, setData] = useState(initial);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [remove, setRemove] = useState<Group['members'][number]>();
  const [selected, setSelected] = useState<number>();
  const [reply, setReply] = useState<number>();
  const { run, error, pending, setError } = useAction();
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef(0);
  const turn = useRef(0);
  const loaded = useRef(initial.items.length);
  const seen = useRef(0);
  const id = initial.id;
  const canWrite = data.enabled && !data.invited && (data.admin || !data.only_admins);
  const count = 1 + data.members.filter((m) => !m.pending).length;
  const close = () => {
    setPanel(undefined);
    setError('');
  };
  const refresh = useCallback(
    async (follow = false) => {
      const request = ++turn.current;
      try {
        const latest = await api<Group>(
          'GET',
          path + '?limit=' + Math.min(100, Math.max(40, loaded.current)),
        );
        if (request !== turn.current) return;
        if (latest.admin !== initial.admin) {
          setGone(true);
          return;
        }
        const scroll = box.current;
        const nearEnd = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
        keep.current = follow || nearEnd ? 0 : -1;
        setFailed(false);
        setData((old) => {
          if (!latest.more || latest.invited) return latest;
          const first = latest.items.at(-1)!.seq;
          if (first > old.last + 1) return latest;
          const rest = old.items.filter((m) => m.seq < first);
          return rest.length ? { ...latest, items: [...latest.items, ...rest], more: old.more } : latest;
        });
      } catch (err) {
        if (request !== turn.current) return;
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) {
          setGone(true);
          announce({ type: 'read' });
        } else setFailed(true);
      }
    },
    [initial.admin, path],
  );
  const security = useGroupSecurity(data, refresh);
  const items = security.items;
  const chosen = items.find((p) => p.seq === selected && !p.deleted);
  const quoted = items.find((p) => p.seq === reply && !p.deleted && !p.locked);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!isLive() && document.visibilityState === 'visible') void refresh();
    }, 15000);
    return () => {
      turn.current++;
      clearInterval(timer);
    };
  }, [refresh]);
  useRealtime((event) => {
    if (event.type === 'resume' || (event.type === 'message' && event.conversation_id === id)) void refresh();
  });
  useLayoutEffect(() => {
    loaded.current = items.length;
    const el = box.current;
    if (el && keep.current >= 0) el.scrollTop = el.scrollHeight - keep.current;
    if (security.decoded || !data.security) keep.current = -1;
  }, [data.items, security.decoded, data.security]);
  const readable = !!security.own && !items[0]?.locked;
  useEffect(() => {
    const mark = () => {
      if (
        !data.last ||
        !readable ||
        data.invited ||
        document.visibilityState !== 'visible' ||
        data.last <= seen.current
      )
        return;
      seen.current = data.last;
      api('PATCH', path, { action: 'read', seq: data.last }).then(
        () => announce({ type: 'read' }),
        () => {
          seen.current = 0;
        },
      );
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [path, data.last, data.invited, readable]);
  const older = () =>
    run('older', async () => {
      const request = turn.current;
      const page = await api<Group>('GET', path + '?before=' + items.at(-1)!.seq);
      if (request !== turn.current) return;
      keep.current = box.current ? box.current.scrollHeight - box.current.scrollTop : 0;
      setData({ ...data, items: [...data.items, ...page.items], more: page.more });
    });
  const act = (action: string, fields: object = {}) =>
    run(action, async () => {
      if (action === 'end') await api('DELETE', path);
      else if (action === 'react' || action === 'edit') {
        if (!('seq' in fields)) return;
        const post = items.find((m) => m.seq === fields.seq);
        if (!post || post.deleted || post.locked || !security.ready) return;
        const text = 'body' in fields ? fields.body : 'emoji' in fields ? fields.emoji : null;
        const seal =
          text === null
            ? null
            : await security.protect(
                action === 'react' ? 'reaction' : 'edit',
                String(text),
                action === 'edit' ? post.privateFiles : [],
                post,
              );
        try {
          await api('PATCH', path, { action, seq: post.seq, seal });
        } catch (err) {
          await refresh();
          throw err;
        }
      } else await api('PATCH', path, { action, ...fields });
      close();
      announce({ type: 'read' });
      if (action === 'end' || action === 'leave') {
        setGone(true);
        router.replace(back);
        return;
      }
      await refresh();
    });
  const send = async (body: string, files: SecretFile[]) => {
    let sent = false;
    await run('send', async () => {
      const seal = await security.protect('post', body, files, undefined, quoted?.seq);
      try {
        await api('POST', path + '/messages', { seal });
      } catch (err) {
        await refresh();
        throw err;
      }
      sent = true;
      setReply(undefined);
      announce({ type: 'read' });
      await refresh(true);
    });
    return sent;
  };
  const label = (m: GroupPost) => (m.mine ? t.fromYou : t.from(m.author || t.nameless));
  const summary = (m: GroupPost) => m.body || t.onlyFiles;
  if (gone)
    return (
      <div className="no-talk">
        <p>{g.gone}</p>
        <Link className="btn" href={back}>
          {t.back}
        </Link>
      </div>
    );
  const confirm =
    panel === 'leave'
      ? [g.leave, g.leaveAsk]
      : panel === 'end'
        ? [g.end, g.endAsk]
        : panel === 'remove'
          ? [g.remove, g.removeAsk]
          : panel === 'delete'
            ? [comments.remove, g.deleteAsk]
            : null;
  const feedback = error && (
    <p className="err" role="alert">
      {error}
    </p>
  );
  const cancel = (
    <button type="button" className="btn" onClick={close}>
      {area.cancel}
    </button>
  );
  return (
    <>
      <header className="talk-head">
        <Link className="icon-btn talk-back" href={back} aria-label={t.back}>
          <Icon name="back" />
        </Link>
        <span className="group-icon" aria-hidden="true">
          {data.icon}
        </span>
        <div className="talk-who">
          <h2>{data.name}</h2>
          <small>
            {data.creator} · {data.invited ? g.pending : count + ' ' + g.people}
          </small>
        </div>
        {security.button}
        {!data.invited && (
          <button
            type="button"
            className="icon-btn"
            aria-label={g.info}
            title={g.info}
            onClick={() => setPanel('info')}
          >
            <Icon name="info" />
          </button>
        )}
      </header>
      {security.modal}
      {security.banner}
      {failed && (
        <button className="btn small" type="button" onClick={() => void refresh()}>
          {t.loadFailed} {t.retry}
        </button>
      )}
      {data.invited ? (
        <div className="group-invitation">
          <span className="group-icon" aria-hidden="true">
            {data.icon}
          </span>
          <div>
            <small>
              {g.pending} · {data.creator}
            </small>
            <h3>{data.name}</h3>
          </div>
          {data.description && <p>{data.description}</p>}
          <p className="sub">{g.inviteText}</p>
          {!data.enabled && <p>{g.disabled}</p>}
          {feedback}
          <div className="actions">
            <button className="btn" type="button" onClick={() => void act('leave')}>
              {g.decline}
            </button>
            <button
              className="btn primary"
              type="button"
              disabled={!data.enabled || !!pending}
              onClick={() => void act('accept')}
            >
              {g.join}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={box}
            className="talk-body group-body"
            tabIndex={0}
            role="region"
            aria-label={t.messages(data.name)}
          >
            {data.more && (
              <button type="button" className="btn small" onClick={() => void older()}>
                {t.older}
              </button>
            )}
            {!items.length && (
              <div className="group-intro">
                <span className="group-icon" aria-hidden="true">
                  {data.icon}
                </span>
                <strong>{data.name}</strong>
                <p>{data.description || g.start}</p>
                {data.admin && (
                  <button type="button" className="btn small" onClick={() => setPanel('info')}>
                    {g.info} · {count}
                  </button>
                )}
              </div>
            )}
            <div role="log" className="talk-log">
              <ol>
                {[...items].reverse().map((m, i, all) => {
                  const date = toLocal(m.created_at, zone);
                  const before = all[i - 1];
                  const newDay = !before || toLocal(before.created_at, zone).day !== date.day;
                  const reactions = [...new Set(m.reactions.map((r) => r.emoji))];
                  return (
                    <Fragment key={m.id}>
                      {newDay && (
                        <li className="talk-day" suppressHydrationWarning>
                          {day(m.created_at)}
                        </li>
                      )}
                      <li className={m.mine ? 'bubble group-bubble mine last' : 'bubble group-bubble last'}>
                        {!m.mine && (
                          <strong className="group-author">
                            {m.author || t.nameless}
                            {m.from_creator && <Icon name="shield" size={13} />}
                          </strong>
                        )}
                        {m.deleted ? (
                          <small className="sub">{g.deleted}</small>
                        ) : m.locked ? (
                          <small className="sub">{g.locked}</small>
                        ) : (
                          <>
                            {m.reply && <blockquote>{m.reply.body || t.onlyFiles}</blockquote>}
                            {m.body && <p>{m.body}</p>}
                            {m.seal ? (
                              m.privateFiles?.map((file) => (
                                <SecureFile key={file.id} group={id} file={file} />
                              ))
                            ) : (
                              <Attachments
                                message={{ attachments: m.attachments, unlock: null }}
                                mine={m.mine}
                                artist={m.author || data.creator}
                              />
                            )}
                          </>
                        )}
                        <div className="group-meta">
                          {!m.deleted &&
                            (m.seal ? (
                              <span title={g.encrypted} aria-label={g.encrypted} role="img">
                                <Icon name="lock" size={12} />
                              </span>
                            ) : (
                              <span>{g.legacy}</span>
                            ))}
                          <time dateTime={m.created_at}>
                            {m.edited && comments.edited + ' · '}
                            {date.time}
                          </time>
                          {reactions.map((emoji) => (
                            <button
                              key={emoji}
                              className="group-reaction"
                              disabled={!canWrite || !security.ready}
                              aria-pressed={m.reactions.some((r) => r.mine && r.emoji === emoji)}
                              onClick={() =>
                                void act('react', {
                                  seq: m.seq,
                                  emoji: m.reactions.some((r) => r.mine && r.emoji === emoji) ? null : emoji,
                                })
                              }
                            >
                              {emoji} {m.reactions.filter((r) => r.emoji === emoji).length}
                            </button>
                          ))}
                          {!m.deleted &&
                            ((canWrite && security.ready && !m.locked) || data.admin || m.mine) && (
                              <button
                                className="icon-btn"
                                type="button"
                                aria-label={t.options(m.locked ? g.locked : summary(m).slice(0, 48))}
                                onClick={() => {
                                  setSelected(m.seq);
                                  setPanel('message');
                                }}
                              >
                                <Icon name="dots" size={18} />
                              </button>
                            )}
                        </div>
                      </li>
                    </Fragment>
                  );
                })}
              </ol>
            </div>
          </div>
          {canWrite ? (
            security.ready && (
              <SecureWriter
                group={id}
                id={'group-' + id + '-' + security.own}
                busy={!!pending}
                error={panel ? '' : error}
                send={send}
                tools={
                  quoted
                    ? () => (
                        <div className="group-quote">
                          <strong>{label(quoted)}</strong>
                          <span>{summary(quoted)}</span>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={area.cancel}
                            onClick={() => setReply(undefined)}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </div>
                      )
                    : undefined
                }
              />
            )
          ) : (
            <div className="composer closed">
              {data.enabled ? g.closed : g.disabled}
              {!panel && feedback}
            </div>
          )}
        </>
      )}
      {panel === 'info' && (
        <Dialog title={g.info} onClose={close}>
          <div className="group-summary">
            <span className="group-icon" aria-hidden="true">
              {data.icon}
            </span>
            <strong>{data.name}</strong>
          </div>
          {data.description && <p className="group-description">{data.description}</p>}
          {data.admin ? (
            <div className="actions">
              <button type="button" className="btn small" onClick={() => setPanel('edit')}>
                <Icon name="edit" size={16} />
                {g.manage}
              </button>
              {data.enabled && data.members.length < GROUP_SIZE && (
                <button type="button" className="btn small primary" onClick={() => setPanel('invite')}>
                  <Icon name="plus" size={16} />
                  {g.invite}
                </button>
              )}
            </div>
          ) : (
            <button type="button" className="btn" onClick={() => void act('mute', { muted: !data.muted })}>
              {data.muted ? g.unmute : g.mute}
            </button>
          )}
          <strong>
            {g.people} · {count}
          </strong>
          <ul className="group-members">
            <li className="group-person">
              <Face image={null} name={data.creator} />
              <strong>{data.creator}</strong>
              <span className="tag">Creator</span>
            </li>
            {data.members.map((person, i) => (
              <li className="group-person" key={person.id ?? i}>
                <Face name={person.name || t.nameless} image={person.avatar && imagePath(person.avatar)} />
                <strong>
                  {person.name || t.nameless}
                  {person.pending && <small>{g.pending}</small>}
                </strong>
                {data.admin && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.detach(person.name || t.nameless)}
                    onClick={() => {
                      setRemove(person);
                      setPanel('remove');
                    }}
                  >
                    <Icon name="minus" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {feedback}
          <button type="button" className="btn" onClick={close}>
            {area.close}
          </button>
          <button
            type="button"
            className="btn quiet group-danger"
            onClick={() => setPanel(data.admin ? 'end' : 'leave')}
          >
            {data.admin ? g.end : g.leave}
          </button>
        </Dialog>
      )}
      {(panel === 'edit' || panel === 'invite') && (
        <GroupEditor
          group={data}
          adding={panel === 'invite'}
          onClose={close}
          onSaved={() => void refresh()}
        />
      )}
      {panel === 'message' && chosen && (
        <Dialog title={label(chosen)} onClose={close}>
          <blockquote className="group-snippet">{summary(chosen)}</blockquote>
          {canWrite && security.ready && !chosen.locked && (
            <>
              <div className="group-emojis" role="group" aria-label={t.react}>
                {MESSAGE_REACTIONS.map((emoji) => {
                  const mine = chosen.reactions.some((r) => r.emoji === emoji && r.mine);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      aria-pressed={mine}
                      onClick={() => void act('react', { seq: chosen.seq, emoji: mine ? null : emoji })}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setReply(chosen.seq);
                  close();
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLTextAreaElement>('.inbox-talk textarea')?.focus(),
                  );
                }}
              >
                {g.reply}
              </button>
              {security.canEdit(chosen) && (
                <button className="btn" type="button" onClick={() => setPanel('correct')}>
                  {area.edit}
                </button>
              )}
            </>
          )}
          {(chosen.mine || data.admin) && (
            <button className="btn group-danger" type="button" onClick={() => setPanel('delete')}>
              {comments.remove}
            </button>
          )}
          {feedback}
          {cancel}
        </Dialog>
      )}
      {panel === 'correct' && chosen && (
        <Dialog title={area.edit} onClose={close}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void act('edit', { seq: chosen.seq, body: new FormData(e.currentTarget).get('body') });
            }}
          >
            <textarea
              name="body"
              className="area"
              aria-label={t.write}
              maxLength={MESSAGE_MAX}
              required
              defaultValue={chosen.body ?? ''}
            />
            {feedback}
            <div className="actions">
              {cancel}
              <button className="btn primary">{area.save}</button>
            </div>
          </form>
        </Dialog>
      )}
      {confirm && (
        <Dialog title={confirm[0]!} onClose={close}>
          {panel === 'remove' && <strong>{remove?.name || t.nameless}</strong>}
          <p>{confirm[1]}</p>
          {feedback}
          <div className="actions">
            {cancel}
            <button
              className="btn danger"
              type="button"
              disabled={!!pending}
              onClick={() =>
                void act(
                  panel!,
                  panel === 'remove' ? { user_id: remove?.id } : panel === 'delete' ? { seq: selected } : {},
                )
              }
            >
              {confirm[0]}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
