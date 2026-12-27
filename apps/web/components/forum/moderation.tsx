'use client';
import { WORD_MAX } from '@aera/core/forum';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import {
  withQuery,
  type CommunityAuthor,
  type CommunityBan,
  type Moderator,
  type QueueItem,
  type WordFilter,
} from '@/lib/community';
import type { Page } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Author, Time } from './parts';
import { BanDialog, ReasonDialog } from './report';
import { useSaid } from './said';

/** Einträge, die auf einen Entscheid warten, auch mehrere auf einmal (FO-14). */
export function Queue({
  first,
  channel,
  status,
  handle,
  home,
  self,
}: {
  first: Page<QueueItem>;
  channel?: 'forum' | 'chat';
  status: 'pending' | 'reported' | 'removed';
  handle: string;
  /** Adresse der Seite des Creators. */
  home: string;
  self: string | null;
}) {
  const t = useMessages();
  const f = t.forum;
  const m = f.moderation;
  const locale = useLocale();
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [chosen, setChosen] = useState<string[]>([]);
  const [removing, setRemoving] = useState<QueueItem[] | null>(null);
  const [banning, setBanning] = useState<CommunityAuthor | null>(null);
  const [toast, say] = useSaid();
  const { run, pending, error } = useAction();
  const base = `/creators/${handle}/moderation`;

  async function decide(action: 'approve' | 'remove', list: QueueItem[], reason?: string) {
    const ids = (type: QueueItem['type']) => list.filter((item) => item.type === type).map(({ id }) => id);
    await api('POST', `${base}/decisions`, {
      action,
      thread_ids: ids('thread'),
      comment_ids: ids('comment'),
      reason,
    });
    const done = list.map(({ id }) => id);
    setItems((all) => all.filter(({ id }) => !done.includes(id)));
    setChosen((all) => all.filter((id) => !done.includes(id)));
    say(m.decided(done.length));
  }
  const selected = items.filter(({ id }) => chosen.includes(id));
  const approve = status === 'reported' ? m.keep : f.approve;
  const buttons = (list: QueueItem[], label?: string) => (
    <>
      <button
        type="button"
        className="btn small"
        aria-label={label && `${approve}: ${label}`}
        aria-disabled={pending !== null}
        onClick={() => run('approve', () => decide('approve', list))}
      >
        <Icon name="ok" size={16} />
        {approve}
      </button>
      {status !== 'removed' && (
        <button
          type="button"
          className="btn small"
          aria-label={label && `${f.remove}: ${label}`}
          onClick={() => setRemoving(list)}
        >
          <Icon name="trash" size={16} />
          {f.remove}
        </button>
      )}
    </>
  );
  return (
    <>
      {items.length === 0 && <p className="sub">{m.empty[status]}</p>}
      {items.length > 1 && (
        <div className="queue-all">
          <label className="check">
            <input
              type="checkbox"
              checked={selected.length === items.length}
              onChange={({ target }) => setChosen(target.checked ? items.map(({ id }) => id) : [])}
            />
            <span>{selected.length ? m.selected(selected.length) : m.selectAll}</span>
          </label>
          {selected.length > 0 && buttons(selected)}
        </div>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <ul className="queue">
        {items.map((item) => {
          const name = item.author.name || t.comments.unnamed;
          return (
            <li key={item.id}>
              <input
                type="checkbox"
                aria-label={m.select(name)}
                checked={chosen.includes(item.id)}
                onChange={({ target }) =>
                  setChosen(target.checked ? [...chosen, item.id] : chosen.filter((id) => id !== item.id))
                }
              />
              <div>
                <p className="thread-meta">
                  <Author author={item.author} t={t} />
                  <Time at={item.created_at} locale={locale} />
                </p>
                <p>
                  <a href={home + item.path}>
                    {item.type === 'thread' ? item.thread.title : m.answerIn(item.thread.title)}
                  </a>{' '}
                  <span className="sub">{item.forum.name}</span>
                </p>
                {item.excerpt && <p className="cp-text">{item.excerpt}</p>}
                {item.images > 0 && <p className="sub">{m.images(item.images)}</p>}
                {item.status_reason && (
                  <p className="sub">
                    {f.reason}: {item.status_reason}
                  </p>
                )}
                {item.reports.length > 0 && (
                  <ul className="reported-by">
                    {item.reports.map((report, i) => (
                      <li key={i}>
                        {m.reportedBy(report.reporter || t.comments.unnamed, report.reason)} ·{' '}
                        <Time at={report.created_at} locale={locale} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="actions start">
                  {buttons([item], name)}
                  {item.author.role === 'member' && item.author.user_id !== self && (
                    <button type="button" className="btn small quiet" onClick={() => setBanning(item.author)}>
                      <Icon name="shield" size={16} />
                      {m.restrict}
                      <span className="vh">: {name}</span>
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {cursor && (
        <button
          type="button"
          className="btn small more"
          aria-disabled={pending !== null}
          onClick={() =>
            run('more', async () => {
              const next = await api<Page<QueueItem>>(
                'GET',
                withQuery(`${base}/queue`, { status, cursor, channel }),
              );
              setItems((all) => [...all, ...next.items]);
              setCursor(next.next_cursor);
            })
          }
        >
          {m.more}
        </button>
      )}
      {removing && (
        <ReasonDialog
          title={f.removeTitle}
          text={f.removeText}
          action={f.remove}
          danger
          required
          onSend={(reason) => decide('remove', removing, reason)}
          onClose={() => setRemoving(null)}
        />
      )}
      {banning && (
        <BanDialog
          handle={handle}
          person={banning}
          onDone={() => say(f.done)}
          onClose={() => setBanning(null)}
        />
      )}
      {toast}
    </>
  );
}

/** Wer gerade stummgeschaltet oder gesperrt ist. */
export function Bans({ first, handle }: { first: Page<CommunityBan>; handle: string }) {
  const t = useMessages();
  const m = t.forum.moderation;
  const locale = useLocale();
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [toast, say] = useSaid();
  const { run, pending, error } = useAction();
  const base = `/creators/${handle}/moderation/bans`;
  return (
    <>
      <p className="sub">{items.length ? m.bansHint : m.bansNone}</p>
      <p className="err" role="alert">
        {error}
      </p>
      <ul className="people-rows">
        {items.map((ban) => {
          const name = ban.name || t.comments.unnamed;
          return (
            <li key={ban.id}>
              <span>
                <strong>{name}</strong> <span className="tag warn">{m.banKinds[ban.kind]}</span>
                <small>
                  {ban.ends_at ? (
                    <>
                      {t.forum.ban.until} <Time at={ban.ends_at} locale={locale} />
                    </>
                  ) : (
                    m.forever
                  )}
                  . {ban.reason}
                </small>
              </span>
              <button
                type="button"
                className="btn small"
                aria-label={`${m.lift}: ${name}`}
                aria-disabled={pending !== null}
                onClick={() =>
                  run('lift', async () => {
                    await api('DELETE', `${base}/${ban.id}`);
                    setItems((all) => all.filter(({ id }) => id !== ban.id));
                    say(m.lifted(name));
                  })
                }
              >
                {m.lift}
              </button>
            </li>
          );
        })}
      </ul>
      {cursor && (
        <button
          type="button"
          className="btn small more"
          onClick={() =>
            run('more', async () => {
              const next = await api<Page<CommunityBan>>('GET', withQuery(base, { cursor }));
              setItems((all) => [...all, ...next.items]);
              setCursor(next.next_cursor);
            })
          }
        >
          {m.more}
        </button>
      )}
      {toast}
    </>
  );
}

/** Moderatoren ernennen und absetzen. Das kann nur der Creator. */
export function Team({ first, forums, handle }: { first: Moderator[]; forums: string[]; handle: string }) {
  const t = useMessages();
  const m = t.forum.moderation;
  const [items, setItems] = useState(first);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<CommunityAuthor[] | null>(null);
  const [toast, say] = useSaid();
  const { run, pending, error } = useAction();
  const change = (user_id: string, name: string, moderator: boolean) =>
    run('change', async () => {
      const list = await api<{ items: Moderator[] }>(
        'PUT',
        `/creators/${handle}/moderation/moderators/${user_id}`,
        { moderator },
      );
      setItems(list.items);
      say(moderator ? m.appointed(name) : m.dismissed(name));
    });
  const known = items.map(({ user_id }) => user_id);
  const hits = found?.filter((person) => person.role !== 'creator' && !known.includes(person.user_id));
  return (
    <>
      <p className="sub">{m.teamHint}</p>
      <ul className="people-rows">
        {items.map(({ user_id, name }) => (
          <li key={user_id}>
            <strong>{name || t.comments.unnamed}</strong>
            <button
              type="button"
              className="btn small"
              aria-label={`${m.dismiss}: ${name}`}
              aria-disabled={pending !== null}
              onClick={() => change(user_id, name, false)}
            >
              {m.dismiss}
            </button>
          </li>
        ))}
      </ul>
      <form
        role="search"
        className="search wide"
        onSubmit={(event) => {
          event.preventDefault();
          void run('search', async () => {
            const lists = await Promise.all(
              forums.map((id) =>
                api<{ items: CommunityAuthor[] }>(
                  'GET',
                  `/forums/${id}/members?query=${encodeURIComponent(query.trim())}`,
                ),
              ),
            );
            const people = new Map(lists.flatMap((list) => list.items.map((p) => [p.user_id, p])));
            setFound([...people.values()]);
          });
        }}
      >
        <input
          type="search"
          aria-label={m.teamSearch}
          placeholder={m.teamSearch}
          maxLength={80}
          required
          value={query}
          onChange={({ target }) => setQuery(target.value)}
        />
        <button className="icon-btn" aria-label={t.studio.searchAction}>
          <Icon name="search" size={18} />
        </button>
      </form>
      <p className="err" role="alert">
        {error}
      </p>
      {hits && (
        <>
          <p role="status" className={hits.length ? 'vh' : 'sub'}>
            {hits.length ? m.found(hits.length) : m.teamNone}
          </p>
          <ul className="people-rows">
            {hits.map((person) => (
              <li key={person.user_id}>
                <Author author={person} t={t} />
                <button
                  type="button"
                  className="btn small"
                  aria-label={`${m.appoint}: ${person.name}`}
                  aria-disabled={pending !== null}
                  onClick={() => change(person.user_id, person.name, true)}
                >
                  {m.appoint}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {toast}
    </>
  );
}

/** Wörter, die einen Eintrag anhalten oder gar nicht erst durchlassen. */
export function Words({ first, handle }: { first: WordFilter[]; handle: string }) {
  const m = useMessages().forum.moderation;
  const router = useRouter();
  const [items, setItems] = useState(first);
  const [word, setWord] = useState('');
  const [action, setAction] = useState<WordFilter['action']>('hold');
  const [toast, say] = useSaid();
  const { run, pending, error } = useAction();
  const save = (next: WordFilter[]) =>
    run('save', async () => {
      const list = await api<{ items: WordFilter[] }>('PUT', `/creators/${handle}/moderation/word-filters`, {
        items: next,
      });
      setItems(list.items);
      setWord('');
      say(m.wordsSaved);
      router.refresh();
    });
  return (
    <>
      <p className="sub">{m.wordsHint}</p>
      <form
        className="word-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = word.trim();
          if (next.length < 2) return document.getElementById('word')?.focus();
          void save([
            ...items.filter((item) => item.word.toLowerCase() !== next.toLowerCase()),
            { word: next, action },
          ]);
        }}
      >
        <div className="field">
          <label htmlFor="word">{m.word}</label>
          <input
            id="word"
            maxLength={WORD_MAX}
            autoComplete="off"
            value={word}
            onChange={({ target }) => setWord(target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="word-action">{m.wordThen}</label>
          <select
            id="word-action"
            value={action}
            onChange={({ target }) => setAction(target.value as WordFilter['action'])}
          >
            <option value="hold">{m.wordActions.hold}</option>
            <option value="block">{m.wordActions.block}</option>
          </select>
        </div>
        <button className="btn" aria-disabled={pending !== null}>
          {m.wordAdd}
        </button>
      </form>
      <p className="err" role="alert">
        {error}
      </p>
      <ul className="people-rows">
        {items.map((item) => (
          <li key={item.word}>
            <span>
              <strong>{item.word}</strong> <small>{m.wordActions[item.action]}</small>
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={m.wordRemove(item.word)}
              onClick={() => save(items.filter((other) => other !== item))}
            >
              <Icon name="close" size={16} />
            </button>
          </li>
        ))}
      </ul>
      {toast}
    </>
  );
}
