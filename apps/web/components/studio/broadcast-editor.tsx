'use client';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { MEMBER_STATUSES, type MemberFilter } from '@aera/core/members';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { sameFilter } from '@/lib/members';
import { priceText } from '@/lib/money';
import type { Broadcast, Segment } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { useAttach, type Attached } from '../inbox/attachments';
import { useAction } from '../use-action';
import { BROADCASTS } from './broadcasts';
import { FilterPicks } from './member-parts';
import { Shell } from './shell';

interface Audience {
  count: number;
  email_count: number;
}

/** Zählt die Empfänger bei jeder Änderung der Auswahl neu. */
function useCount(filter: MemberFilter) {
  const query = new URLSearchParams(
    Object.entries(filter).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])),
  ).toString();
  const [counted, setCounted] = useState<{ query: string; audience: Audience | null } | null>(null);
  useEffect(() => {
    let current = true;
    const show = (audience: Audience | null) => current && setCounted({ query, audience });
    api<Audience>('GET', `/broadcasts/audience?${query}`).then(show, () => show(null));
    return () => void (current = false);
  }, [query]);
  return counted?.query === query ? counted.audience : undefined;
}

/** Rundnachricht schreiben, ändern oder nach einem Fehler nochmals schicken (D-5). */
export function BroadcastEditor({
  broadcast,
  segments,
  start,
}: {
  broadcast?: Broadcast;
  segments: Segment[];
  /** Auswahl aus der Adresse, zum Beispiel aus der Mitgliederliste. */
  start: MemberFilter;
}) {
  const { broadcasts: t, area, studio } = useMessages();
  const e = area.editor;
  const { data, say, refresh } = useArea();
  const { user, creator, payout, guardian } = data;
  const router = useRouter();
  const [filter, setFilter] = useState(broadcast?.filter ?? start);
  const [text, setText] = useState(broadcast?.body ?? '');
  const [files, setFiles] = useState<Attached>({
    files: (broadcast?.attachments ?? []).map(({ id, file_name: name, kind }) => ({ id, name, kind })),
    paid: Boolean(broadcast?.unlock_price),
    price: broadcast?.unlock_price ? priceText(broadcast.unlock_price.amount_minor) : '',
  });
  const [email, setEmail] = useState(broadcast?.send_as_email ?? true);
  const [later, setLater] = useState(
    broadcast?.status === 'scheduled' && Date.parse(broadcast.send_at) > Date.now(),
  );
  const [plan, setPlan] = useState(() =>
    later
      ? toLocal(broadcast!.send_at, user.time_zone)
      : { day: addDays(toLocal(new Date(), user.time_zone).day, 1), time: '18:00' },
  );
  const [errors, setErrors] = useState<{ text?: string; time?: string }>({});
  const [asking, setAsking] = useState<'send' | 'delete' | 'leave' | null>(null);
  const [dirty, setDirty] = useState(false);
  const { run, pending, error } = useAction();
  const audience = useCount(filter);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setDirty(true);
      setErrors({});
      set(value);
    };
  const attach = useAttach(
    files,
    (update) => {
      setDirty(true);
      setErrors({});
      setFiles(update);
    },
    {
      currency: broadcast?.unlock_price?.currency ?? creator.default_currency,
      named: true,
      sale: guardian !== 'not_required' ? 'none' : payout.status === 'active' ? 'open' : 'payout',
    },
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const segment = segments.find((one) => sameFilter(one.filter, filter));
  const leave = () => {
    setDirty(false);
    router.push(BROADCASTS);
    refresh();
  };
  const sendAt = () => (plan.day && plan.time ? fromLocal(plan.day, plan.time, user.time_zone) : null);
  /** Ergibt den Preis der Anhänge oder undefined, wenn noch etwas fehlt. */
  const check = () => {
    const missing = !text.trim() && !files.files.length ? t.textMissing : undefined;
    const at = later ? sendAt() : undefined;
    const time = at === null ? e.timeMissing : at && at <= new Date() ? e.timePast : undefined;
    setErrors({ text: missing, time });
    const price = attach.check();
    if (missing) document.getElementById('broadcast-text')?.focus();
    else if (price !== undefined && time) document.getElementById('broadcast-day')?.focus();
    return missing || time || attach.busy ? undefined : price;
  };
  const save = () => {
    const price = check();
    if (price === undefined) return setAsking(null);
    void run('save', async () => {
      const body = {
        ...(text.trim() && { body: text.trim() }),
        media_ids: files.files.map((file) => file.id),
        ...(price && { unlock_price: price }),
        filter: Object.fromEntries(Object.entries(filter).filter(([, value]) => value)),
        send_as_email: email,
        send_at: later ? sendAt()!.toISOString() : null,
      };
      const saved = await (broadcast
        ? api<Broadcast>('PUT', `/broadcasts/${broadcast.id}`, body)
        : api<Broadcast>('POST', '/broadcasts', body));
      const waits = saved.attachments.some((file) => file.status !== 'ready');
      say(later ? t.planned : waits ? t.sentVideo : t.sent);
      leave();
    }).then(() => setAsking(null));
  };
  return (
    <Shell
      view="broadcasts"
      title={broadcast ? t.edit : t.create}
      back={{ href: BROADCASTS, label: studio.broadcasts }}
    >
      <form
        className="panel broadcast-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || check() === undefined) return;
          if (later) save();
          else setAsking('send');
        }}
      >
        {broadcast?.status === 'failed' && (
          <p className="inner err" role="status">
            {t.failed}
          </p>
        )}
        <div className="inner" role="group" aria-labelledby="broadcast-to">
          <h2 id="broadcast-to">{t.to}</h2>
          <div className="picks">
            {segments.length > 0 && (
              <select
                aria-label={t.segment}
                value={segment?.id ?? ''}
                onChange={({ target }) =>
                  change(setFilter)(segments.find((one) => one.id === target.value)?.filter ?? {})
                }
              >
                <option value="">{t.segmentNone}</option>
                {segments.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label={t.standing}
              value={filter.status ?? ''}
              onChange={({ target }) =>
                change(setFilter)({
                  ...filter,
                  status: MEMBER_STATUSES.find((status) => status === target.value),
                })
              }
            >
              <option value="">{t.everyone}</option>
              {MEMBER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t.only[status]}
                </option>
              ))}
            </select>
            <FilterPicks filter={filter} pick={(picked) => change(setFilter)({ ...filter, ...picked })} />
          </div>
          {filter.query && (
            <p className="between">
              {t.named(filter.query)}
              <button
                type="button"
                className="btn small"
                onClick={() => change(setFilter)({ ...filter, query: undefined })}
              >
                {t.namedRemove}
              </button>
            </p>
          )}
          <div>
            <p role="status">
              {audience === undefined
                ? t.counting
                : audience === null
                  ? t.countFailed
                  : audience.count
                    ? t.reaches(audience.count, email ? audience.email_count : null)
                    : t.nobody}
            </p>
            <p className="sub">{t.reachesNote}</p>
          </div>
        </div>
        <div className="inner">
          <div className="field">
            <label htmlFor="broadcast-text">{t.text}</label>
            <textarea
              id="broadcast-text"
              className="area"
              rows={7}
              maxLength={MESSAGE_MAX}
              placeholder={t.textHint}
              value={text}
              onChange={({ target }) => change(setText)(target.value)}
              aria-invalid={Boolean(errors.text)}
              aria-describedby="broadcast-text-error"
            />
            <p className="err" id="broadcast-text-error">
              {errors.text}
            </p>
          </div>
          <div className="broadcast-files">
            {attach.row}
            {attach.list}
          </div>
        </div>
        <div className="inner" role="group" aria-labelledby="broadcast-when">
          <h2 id="broadcast-when">{t.when}</h2>
          <div className="radios">
            {[false, true].map((value) => (
              <label key={String(value)}>
                <input
                  type="radio"
                  name="when"
                  checked={later === value}
                  onChange={() => change(setLater)(value)}
                />
                {value ? e.planned : e.now}
              </label>
            ))}
          </div>
          {later && (
            <div>
              <div className="moment">
                {(['day', 'time'] as const).map((key) => (
                  <div className="field" key={key}>
                    <label htmlFor={`broadcast-${key}`}>{e[key]}</label>
                    <input
                      id={`broadcast-${key}`}
                      type={key === 'day' ? 'date' : 'time'}
                      value={plan[key]}
                      onChange={({ target }) => change(setPlan)({ ...plan, [key]: target.value })}
                      aria-invalid={Boolean(errors.time)}
                      aria-describedby="broadcast-time-error broadcast-zone"
                    />
                  </div>
                ))}
              </div>
              <p className="err" id="broadcast-time-error">
                {errors.time}
              </p>
              <p className="sub" id="broadcast-zone">
                {e.zone(user.time_zone)}
              </p>
            </div>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={email}
              onChange={({ target }) => change(setEmail)(target.checked)}
            />
            <span>
              <strong>{t.email}</strong>
              <small>{t.emailText}</small>
            </span>
          </label>
        </div>
        <div className="inner">
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            {broadcast && (
              <button type="button" className="btn quiet" onClick={() => setAsking('delete')}>
                {t.delete}
              </button>
            )}
            <button type="button" className="btn" onClick={() => (dirty ? setAsking('leave') : leave())}>
              {area.cancel}
            </button>
            <button
              className="btn primary"
              aria-disabled={pending !== null || attach.busy || (!later && audience?.count === 0)}
            >
              {later ? t.plan : t.send(audience ? audience.count : null)}
            </button>
          </div>
        </div>
      </form>
      {asking === 'send' && (
        <Confirm
          title={audience ? t.confirmTitle(audience.count) : t.create}
          text={t.confirmText}
          action={t.confirm}
          tone="primary"
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={save}
        />
      )}
      {asking === 'leave' && (
        <Confirm
          title={e.discardTitle}
          text={e.discardText}
          action={e.discard}
          pending={false}
          onClose={() => setAsking(null)}
          onConfirm={leave}
        />
      )}
      {asking === 'delete' && (
        <Confirm
          title={t.deleteTitle}
          text={t.deleteText}
          action={t.delete}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void run('delete', async () => {
              await api('DELETE', `/broadcasts/${broadcast!.id}`);
              say(t.deleted);
              leave();
            }).then(() => setAsking(null))
          }
        />
      )}
    </Shell>
  );
}
