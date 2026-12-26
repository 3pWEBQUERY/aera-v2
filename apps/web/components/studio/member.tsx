'use client';
import { useDirectSecurity } from '../inbox/direct-security';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { NOTE_MAX } from '@aera/core/members';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { inboxPath } from '@/lib/inbox';
import { formatPrice } from '@/lib/money';
import type { Conversation, Member, MemberAccess, MemberDetail, MemberNote } from '@/lib/types';
import { Badges } from '../badges';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { MemberTag, PaymentRow, useDay } from './member-parts';
import { Shell } from './shell';

/** Alles zu einem Mitglied: Stand, Zugang, Zahlungen, Verlauf und eigene Notizen (ST-4). */
export function MemberPage({ detail }: { detail: MemberDetail }) {
  const t = useMessages().members;
  const { member, payments, events } = detail;
  const day = useDay();
  const { features } = useArea().data;
  const [writing, setWriting] = useState(false);
  const mayWrite =
    ['active', 'past_due', 'paused'].includes(member.status) &&
    features.some((f) => f.key === 'inbox' && f.enabled);
  return (
    <Shell
      view="people"
      title={member.name || member.email || t.noName}
      back={{ href: '/studio/mitglieder', label: t.back }}
      actions={
        mayWrite && (
          <button type="button" className="btn small" onClick={() => setWriting(true)}>
            {t.write}
          </button>
        )
      }
    >
      {writing && <WriteDialog member={member} onClose={() => setWriting(false)} />}
      <div className="member">
        <div className="stack wide">
          <Facts detail={detail} />
          <Listing
            title={t.payments}
            none={t.paymentsNone}
            items={payments.map((payment) => (
              <PaymentRow key={payment.id} payment={payment} />
            ))}
          />
          {events.length > 0 && (
            <Listing
              title={t.history}
              items={events.map((event, i) => (
                <li key={i} className="between">
                  <span>{t.events[event.type as keyof typeof t.events] ?? event.type}</span>
                  <small>{day(event.occurred_at)}</small>
                </li>
              ))}
            />
          )}
        </div>
        <div className="stack wide">
          <Access detail={detail} />
          <Notes userId={member.user_id} notes={detail.notes} />
        </div>
      </div>
    </Shell>
  );
}

/** Erste Nachricht oder eine weitere, danach geht es im Postfach weiter. */
function WriteDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { area, members: t } = useMessages();
  const security = useDirectSecurity('member_id=' + member.user_id);
  const router = useRouter();
  const [text, setText] = useState('');
  const { run, pending, error, setError } = useAction();
  return (
    <Dialog title={t.write} onClose={onClose}>
      {security.button}
      {security.notice}
      {security.modal}
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) {
            setError(t.noteMissing);
            document.getElementById('write-text')?.focus();
            return;
          }
          if (!security.ready) return;
          void run('write', async () => {
            const { id } = await api<Conversation>('POST', `/members/${member.user_id}/messages`, {
              ...(await security.protect(text.trim())),
            }).catch(async (err) => {
              await security.refresh();
              throw err;
            });
            router.push(`${inboxPath.creator}/${id}`);
          });
        }}
      >
        <div className="field">
          <label htmlFor="write-text">{t.writeTo(member.name || member.email || t.noName)}</label>
          <textarea
            id="write-text"
            rows={5}
            maxLength={MESSAGE_MAX}
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              setError('');
            }}
            aria-invalid={Boolean(error)}
            aria-describedby="write-error"
          />
          <p className="err" id="write-error" role="alert">
            {error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button
            className="btn primary"
            disabled={!security.ready}
            aria-disabled={pending !== null || !security.ready}
          >
            {t.send}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const SHOWN = 5;

/** Kurze Liste; der Rest kommt auf Wunsch. */
function Listing({ title, none, items }: { title: string; none?: string; items: React.ReactNode[] }) {
  const t = useMessages().studio;
  const [all, setAll] = useState(false);
  const id = useId();
  return (
    <section className="panel" aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>
      </header>
      {items.length ? (
        <ul className="rows inner-rows">{all ? items : items.slice(0, SHOWN)}</ul>
      ) : (
        <p className="nothing">{none}</p>
      )}
      {!all && items.length > SHOWN && (
        <div className="inner">
          <button type="button" className="btn small" onClick={() => setAll(true)}>
            {t.all}
          </button>
        </div>
      )}
    </section>
  );
}

function Facts({ detail: { member, badges } }: { detail: MemberDetail }) {
  const t = useMessages().members;
  const { data } = useArea();
  const day = useDay();
  const tier = data.tiers.find((x) => x.id === member.tier_id)?.name;
  const facts: [string, React.ReactNode, string?][] = [
    [
      t.email,
      member.email ? <a href={`mailto:${member.email}`}>{member.email}</a> : <small>{t.emailHidden}</small>,
    ],
    [t.tier, tier ?? t.noTier, member.status === 'follower' && tier ? t.granted : undefined],
    [t.first, day(member.member_since)],
    ...(member.months
      ? [
          [
            t.duration,
            member.status === 'canceled' ? t.durationEnded(member.months) : t.monthCount(member.months),
          ] as [string, string],
        ]
      : []),
    ...(badges.length
      ? [[t.badges, <Badges key="badges" list={badges} />] as [string, React.ReactNode]]
      : []),
    member.total_spent.length
      ? [
          t.spent,
          member.total_spent.map((sum) => formatPrice(sum.amount_minor, sum.currency)).join(' + '),
          t.spentNote,
        ]
      : [t.spent, t.nothingSpent],
  ];
  return (
    <section className="panel" aria-labelledby="facts-title">
      <header className="between">
        <h2 id="facts-title">{t.facts}</h2>
        {member.status === 'follower' ? (
          <span className="tag calm">{t.status.follower}</span>
        ) : (
          <MemberTag {...member} />
        )}
      </header>
      {member.at_risk && (
        <div className="inner">
          <p className="notice">{t.fadingText}</p>
        </div>
      )}
      <dl className="pairs">
        {facts.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Access({ detail: { member, access } }: { detail: MemberDetail }) {
  const { area, members: t } = useMessages();
  const { act } = useArea();
  const day = useDay();
  const [giving, setGiving] = useState(false);
  const path = `/members/${member.user_id}/access`;
  const remove = ({ id, resource_type, resource_id, ends_at }: MemberAccess) =>
    act(
      () => api('DELETE', `${path}/${id}`),
      t.accessRemoved,
      () => api('POST', path, { resource_type, resource_id, ends_at }),
    );
  return (
    <section className="panel" aria-labelledby="access-title">
      <header className="between">
        <h2 id="access-title">{t.access}</h2>
        <button type="button" className="btn small" onClick={() => setGiving(true)}>
          {t.accessGive}
        </button>
      </header>
      {access.length ? (
        <ul className="rows inner-rows">
          {access.map((item) => {
            const title = item.title || area.untitled;
            return (
              <li key={item.id} className="between">
                <span>
                  <strong>{title}</strong>
                  <small>
                    {t.source[item.source_type]}
                    {/* Bei der Mitgliedschaft ist das Ende nur die laufende Periode. */}
                    {item.ends_at &&
                      item.source_type !== 'subscription' &&
                      // Das Ende ist der Anfang des nächsten Tages.
                      `, ${t.until(day(new Date(Date.parse(item.ends_at) - 1).toISOString()))}`}
                  </small>
                </span>
                {item.source_type === 'manual' && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.accessRemove(title)}
                    onClick={() => remove(item)}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="nothing">{t.accessNone}</p>
      )}
      {giving && <AccessDialog path={path} onClose={() => setGiving(false)} />}
    </section>
  );
}

function AccessDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const { area, members: t } = useMessages();
  const { data, say, refresh } = useArea();
  const zone = data.user.time_zone;
  const [target, setTarget] = useState('');
  const [last, setLast] = useState('');
  const [wrong, setWrong] = useState<'target' | 'last' | null>(null);
  const { run, pending, error } = useAction();
  const today = toLocal(new Date(), zone).day;
  const groups = [
    ['tier', data.tiers.map((x) => ({ ...x, title: x.name }))],
    ['product', data.products.map((x) => ({ ...x, title: x.name }))],
    ['course', data.courses.map((x) => ({ ...x, title: x.name }))],
    ['post', data.posts],
  ] as const;
  const offered = groups
    .map(([kind, items]) => [kind, items.filter((item) => item.status === 'published')] as const)
    .filter(([, items]) => items.length);

  function submit() {
    const problem = !target ? 'target' : last && last < today ? 'last' : null;
    setWrong(problem);
    if (problem) return document.getElementById(`access-${problem}`)?.focus();
    const [resource_type, resource_id] = target.split(' ');
    void run('give', async () => {
      const ends_at = last ? fromLocal(addDays(last, 1), '00:00', zone).toISOString() : null;
      await api('POST', path, { resource_type, resource_id, ends_at });
      onClose();
      refresh();
      say(t.accessGiven);
    });
  }
  if (!offered.length)
    return (
      <Dialog title={t.accessGive} onClose={onClose}>
        <p>{t.accessNothing}</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.close}
          </button>
        </div>
      </Dialog>
    );
  return (
    <FormSheet
      title={t.accessGive}
      action={t.accessGive}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onSubmit={submit}
    >
      <p>{t.accessText}</p>
      <div className="field">
        <label htmlFor="access-target">{t.accessTo}</label>
        <select
          id="access-target"
          value={target}
          onChange={(event) => {
            setTarget(event.target.value);
            setWrong(null);
          }}
          aria-invalid={wrong === 'target'}
          aria-describedby="access-target-error"
        >
          <option value="">{t.accessChoose}</option>
          {offered.map(([kind, items]) => (
            <optgroup key={kind} label={t.kinds[kind]}>
              {items.map((item) => (
                <option key={item.id} value={`${kind} ${item.id}`}>
                  {item.title || area.untitled}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="err" id="access-target-error">
          {wrong === 'target' && t.accessMissing}
        </p>
      </div>
      <div className="field">
        <label htmlFor="access-last">{t.accessUntil}</label>
        <input
          id="access-last"
          type="date"
          min={today}
          value={last}
          onChange={(event) => {
            setLast(event.target.value);
            setWrong(null);
          }}
          aria-invalid={wrong === 'last'}
          aria-describedby="access-last-hint"
        />
        <p className={wrong === 'last' ? 'err' : 'sub'} id="access-last-hint">
          {wrong === 'last' ? t.accessPast : t.accessUntilHint}
        </p>
      </div>
    </FormSheet>
  );
}

function Notes({ userId, notes }: { userId: string; notes: MemberNote[] }) {
  const t = useMessages().members;
  const path = `/members/${userId}/notes`;
  const day = useDay();
  const { say, refresh } = useArea();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { run, pending } = useAction();
  return (
    <section className="panel" aria-labelledby="notes-title">
      <header>
        <h2 id="notes-title">{t.notes}</h2>
        <small>{t.notesText}</small>
      </header>
      <div className="inner">
        <NoteForm label={t.note} onSave={(body) => api('POST', path, { body })} />
      </div>
      {notes.length > 0 && (
        <ul className="rows inner-rows">
          {notes.map((note) =>
            editing === note.id ? (
              <li key={note.id}>
                <NoteForm
                  label={t.noteEdit}
                  start={note.body}
                  onSave={(body) => api('PATCH', `${path}/${note.id}`, { body })}
                  onDone={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={note.id} className="between memo">
                <span>
                  {note.body}
                  <small>{day(note.created_at)}</small>
                </span>
                <span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.noteEdit}
                    onClick={() => setEditing(note.id)}
                  >
                    <Icon name="edit" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.noteDelete}
                    onClick={() => setDeleting(note.id)}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {deleting && (
        <Confirm
          title={t.noteDeleteTitle}
          text={t.noteDeleteText}
          action={t.noteDelete}
          pending={pending !== null}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `${path}/${deleting}`);
              setDeleting(null);
              refresh();
              say(t.noteDeleted);
            })
          }
        />
      )}
    </section>
  );
}

function NoteForm({
  label,
  start = '',
  onSave,
  onDone,
}: {
  label: string;
  start?: string;
  onSave: (body: string) => Promise<unknown>;
  /** Gesetzt beim Bearbeiten einer bestehenden Notiz. */
  onDone?: () => void;
}) {
  const { area, members: t } = useMessages();
  const { say, refresh } = useArea();
  const [text, setText] = useState(start);
  const { run, pending, error, setError } = useAction();
  const id = onDone ? 'note-edit' : 'note-new';
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) {
          setError(t.noteMissing);
          document.getElementById(id)?.focus();
          return;
        }
        void run('save', async () => {
          await onSave(text.trim());
          setText('');
          onDone?.();
          refresh();
          say(t.noteSaved);
        });
      }}
    >
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <textarea
          id={id}
          rows={3}
          maxLength={NOTE_MAX}
          autoFocus={Boolean(onDone)}
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            setError('');
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
        />
        <p className="err" id={`${id}-error`} role="alert">
          {error}
        </p>
      </div>
      <div className="actions start">
        <button className="btn small" aria-disabled={pending !== null}>
          {t.noteSave}
        </button>
        {onDone && (
          <button type="button" className="btn small quiet" onClick={onDone}>
            {area.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
