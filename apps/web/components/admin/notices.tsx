'use client';
import { MESSAGE_AUDIENCES, MESSAGE_SEVERITIES, SYSTEM_MESSAGE_MAX } from '@aera/core/flags';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import type { SystemMessage, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { PlatformShell } from './platform';
import { Pager } from './shell';

/** Hinweise, die oben auf jeder Seite stehen, etwa zu Wartung oder einer Störung (A-9). */
export function Notices({
  user,
  items,
  next_cursor,
  now,
  paged,
}: {
  user: User;
  items: SystemMessage[];
  next_cursor: string | null;
  now: number;
  paged: boolean;
}) {
  const t = useMessages().admin;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [writing, setWriting] = useState(false);
  const time = (at: string) => postTime(at, user.time_zone, locale);
  const end = (item: SystemMessage) =>
    run(item.id, async () => {
      await api('DELETE', `/admin/system-messages/${item.id}`);
      router.refresh();
    });
  return (
    <PlatformShell user={user} tab="notices">
      <section className="panel" aria-labelledby="notices-title">
        <header className="with-tag">
          <div>
            <h2 id="notices-title">{t.notices}</h2>
            <p className="sub">{t.noticesText}</p>
          </div>
          <button type="button" className="btn small primary" onClick={() => setWriting(true)}>
            {t.writeNotice}
          </button>
        </header>
        {items.length ? (
          <ul className="entries">
            {items.map((item) => {
              const over = item.ends_at !== null && Date.parse(item.ends_at) <= now;
              const state = over ? 'over' : Date.parse(item.starts_at) > now ? 'planned' : 'live';
              return (
                <li key={item.id}>
                  <div>
                    <p>{item.body}</p>
                    <small>
                      {t.severity[item.severity]}, {t.audience[item.audience]}, {t.from(time(item.starts_at))}
                      {item.ends_at && ` ${t.to(time(item.ends_at))}`}
                    </small>
                  </div>
                  <span className={`tag ${state === 'live' ? 'plan' : 'calm'}`}>{t.noticeState[state]}</span>
                  {!over && (
                    <button
                      type="button"
                      className="btn small"
                      aria-disabled={pending !== null}
                      onClick={() => end(item)}
                    >
                      {t.endNotice}
                      <span className="vh">: {item.body}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="nothing">{t.noNotices}</p>
        )}
        <p className="err in-panel" role="alert">
          {error}
        </p>
      </section>
      <Pager path="/admin/plattform/hinweise" next={next_cursor} paged={paged} />
      {writing && <NoticeDialog user={user} onClose={() => setWriting(false)} />}
    </PlatformShell>
  );
}

function NoticeDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [draft, setDraft] = useState({
    audience: 'all',
    severity: 'info',
    body_de: '',
    body_en: '',
    first: '',
    last: '',
  });
  const [checked, setChecked] = useState(false);
  const today = toLocal(new Date(), user.time_zone).day;
  const set = (key: keyof typeof draft) => ({
    id: `notice-${key}`,
    value: draft[key],
    onChange: ({ target }: { target: { value: string } }) =>
      setDraft((old) => ({ ...old, [key]: target.value })),
  });
  const missing = (key: 'body_de' | 'body_en') => checked && !draft[key].trim();
  const wrongEnd = draft.last !== '' && draft.last < (draft.first || today);
  return (
    <Dialog title={t.writeNotice} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          const { first, last, ...body } = draft;
          const field = !body.body_de.trim()
            ? 'body_de'
            : !body.body_en.trim()
              ? 'body_en'
              : wrongEnd
                ? 'last'
                : null;
          if (field) return document.getElementById(`notice-${field}`)?.focus();
          void run('notice', async () => {
            await api('POST', '/admin/system-messages', {
              ...body,
              starts_at: first > today ? fromLocal(first, '00:00', user.time_zone) : undefined,
              ends_at: last ? fromLocal(addDays(last, 1), '00:00', user.time_zone) : undefined,
            });
            onClose();
            router.refresh();
          });
        }}
      >
        <div className="two-fields">
          <div className="field">
            <label htmlFor="notice-audience">{t.noticeFor}</label>
            <select {...set('audience')}>
              {MESSAGE_AUDIENCES.map((key) => (
                <option key={key} value={key}>
                  {t.audience[key]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="notice-severity">{t.noticeKind}</label>
            <select {...set('severity')}>
              {MESSAGE_SEVERITIES.map((key) => (
                <option key={key} value={key}>
                  {t.severity[key]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {(['body_de', 'body_en'] as const).map((key) => (
          <div className="field" key={key}>
            <label htmlFor={`notice-${key}`}>{t[key]}</label>
            <textarea
              rows={3}
              maxLength={SYSTEM_MESSAGE_MAX}
              lang={key.slice(-2)}
              aria-invalid={missing(key)}
              aria-describedby={`notice-${key}-error`}
              {...set(key)}
            />
            <p className="err" id={`notice-${key}-error`}>
              {missing(key) && t.noticeMissing}
            </p>
          </div>
        ))}
        <div className="two-fields">
          <div className="field">
            <label htmlFor="notice-first">{t.firstDay}</label>
            <input type="date" min={today} {...set('first')} />
          </div>
          <div className="field">
            <label htmlFor="notice-last">{t.lastDay}</label>
            <input
              type="date"
              min={draft.first || today}
              aria-invalid={checked && wrongEnd}
              aria-describedby="notice-last-error"
              {...set('last')}
            />
            <p className="err" id="notice-last-error">
              {checked && wrongEnd && t.lastDayWrong}
            </p>
          </div>
        </div>
        <p className="sub">{t.daysHint}</p>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.publishNotice}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
