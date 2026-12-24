'use client';
import {
  GOAL_COUNTS,
  GOAL_TARGET_MAX,
  GOAL_TARGET_MIN,
  GOAL_TEXT_MAX,
  GOAL_TITLE_MAX,
  type GoalCounts,
} from '@aera/core/goals';
import { fromLocal, toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { Goal } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { Segments } from '../alerts/segments';
import { GoalProgress } from '../goal';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

type Field = 'title' | 'target' | 'end';

/** Neues Ziel oder Änderungen daran. */
function GoalForm({
  goal,
  onDone,
  onClose,
}: {
  goal: Goal | null;
  onDone: (goal: Goal) => void;
  onClose: () => void;
}) {
  const t = useMessages().goals;
  const { creator, user } = useArea().data;
  const zone = user.time_zone;
  const id = useId();
  const [counts, setCounts] = useState<GoalCounts>(goal?.counts ?? 'tips');
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({});
  const { run, pending, error } = useAction();
  const lastDay = goal?.ends_at ? toLocal(goal.ends_at, zone).day : '';
  const today = toLocal(new Date(), zone).day;
  const about = (field: Field) => ({
    id: `${id}-${field}`,
    'aria-invalid': Boolean(wrong[field]),
    'aria-describedby': `${id}-${field}-error ${id}-${field}-hint`,
  });
  const problem = (field: Field) => (
    <p className="err" id={`${id}-${field}-error`}>
      {wrong[field]}
    </p>
  );
  return (
    <FormSheet
      title={goal ? t.edit(goal.title) : t.add}
      action={goal ? t.save : t.create}
      changed={counts !== (goal?.counts ?? 'tips')}
      onChange={() => setWrong({})}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onSubmit={(form) => {
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const target_minor = parsePrice(text('target'));
        const day = text('end');
        const errors: typeof wrong = {
          ...(!text('title') && { title: t.titleMissing }),
          ...((target_minor === null || target_minor < GOAL_TARGET_MIN || target_minor > GOAL_TARGET_MAX) && {
            target: t.targetWrong,
          }),
          ...(day && day !== lastDay && day < today && { end: t.endWrong }),
        };
        setWrong(errors);
        const first = (['title', 'target', 'end'] as const).find((field) => errors[field]);
        if (first) return document.getElementById(`${id}-${first}`)?.focus();
        const ends_at =
          day === lastDay
            ? (goal?.ends_at ?? null)
            : day
              ? fromLocal(day, '23:59', zone).toISOString()
              : null;
        void run('save', async () =>
          onDone(
            await api<Goal>(goal ? 'PATCH' : 'POST', goal ? `/funding-goals/${goal.id}` : '/funding-goals', {
              title: text('title'),
              text: text('text'),
              target_minor,
              counts,
              ends_at,
            }),
          ),
        );
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-title`}>{t.title}</label>
        <input
          {...about('title')}
          name="title"
          maxLength={GOAL_TITLE_MAX}
          autoComplete="off"
          defaultValue={goal?.title}
        />
        {problem('title')}
        <p className="sub" id={`${id}-title-hint`}>
          {t.titleHint}
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-text`}>{t.body}</label>
        <textarea
          id={`${id}-text`}
          name="text"
          rows={4}
          maxLength={GOAL_TEXT_MAX}
          defaultValue={goal?.text}
        />
      </div>
      <div className="field short-field">
        <label htmlFor={`${id}-target`}>{t.target}</label>
        <span className="affix">
          <span className="before">{goal?.currency ?? creator.default_currency}</span>
          <input
            {...about('target')}
            aria-describedby={`${id}-target-error`}
            name="target"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={goal ? priceText(goal.target_minor) : ''}
          />
        </span>
        {problem('target')}
      </div>
      <div>
        <Segments
          label={t.counts}
          options={GOAL_COUNTS.map((key) => [key, t.countsNames[key]])}
          value={counts}
          onChange={setCounts}
        />
        <p className="sub goal-counts" aria-live="polite">
          {t.countsHint[counts]}
        </p>
      </div>
      <div className="field short-field">
        <label htmlFor={`${id}-end`}>{t.end}</label>
        <input {...about('end')} name="end" type="date" defaultValue={lastDay} />
        {problem('end')}
        <p className="sub" id={`${id}-end-hint`}>
          {t.endHint}
        </p>
      </div>
    </FormSheet>
  );
}

/** Finanzierungsziel im Studio (E-11): das laufende zuoberst, darunter die früheren. */
export function Goals({ first }: { first: Goal[] }) {
  const t = useMessages().goals;
  const locale = useLocale();
  const { data, say, act } = useArea();
  const zone = data.user.time_zone;
  const [items, setItems] = useState(first);
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const [removing, setRemoving] = useState<Goal | null>(null);
  const { run, pending, error } = useAction();
  const on = (key: string) => data.features.some((f) => f.key === key && f.enabled);
  const current = items.find((goal) => !goal.closed_at);
  const past = items.filter((goal) => goal.closed_at);
  const date = (at: string) => postDate(at, zone, locale);
  const put = (next: Goal) =>
    setItems((list) =>
      list.some((goal) => goal.id === next.id)
        ? list.map((goal) => (goal.id === next.id ? next : goal))
        : // Ein abgelaufenes Ziel hat der Server für das neue geschlossen.
          [next, ...list.map((goal) => ({ ...goal, closed_at: goal.closed_at ?? next.starts_at }))],
    );
  const close = async (goal: Goal, closed: boolean) =>
    put(await api<Goal>('PATCH', `/funding-goals/${goal.id}`, { closed }));
  const add = (
    <button type="button" className="btn primary" onClick={() => setEditing('new')}>
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  const tools = (goal: Goal) => (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={t.edit(goal.title)}
        onClick={() => setEditing(goal)}
      >
        <Icon name="edit" size={18} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t.remove(goal.title)}
        onClick={() => setRemoving(goal)}
      >
        <Icon name="trash" size={18} />
      </button>
    </>
  );
  return (
    <Shell view="goal">
      <p className="sub">{t.text}</p>
      <section className="panel" aria-labelledby="goal-current">
        <header className="between">
          <h2 id="goal-current">{t.current}</h2>
          {current && (
            <span className="refer-actions">
              <button
                type="button"
                className="btn small"
                aria-label={t.closeLabel(current.title)}
                aria-disabled={pending !== null}
                onClick={() =>
                  void run('close', async () => {
                    await close(current, true);
                    say(t.closed, () => void run('close', () => close(current, false)));
                  })
                }
              >
                {t.close}
              </button>
              {tools(current)}
            </span>
          )}
        </header>
        {current ? (
          <div className="inner goal-studio">
            <h3>{current.title}</h3>
            <GoalProgress goal={current} t={t} locale={locale} zone={zone} />
            {current.state === 'ended' && (
              <div className="goal-off">
                <p>{t.timeUp}</p>
                {add}
              </div>
            )}
            {!data.state.paid_offers_visible && <p className="sub">{t.payoutFirst}</p>}
            {!on('tips') && (
              <div className="goal-off">
                <p>{t.tipsOff}</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    act(() => api('PATCH', '/creators/me/features/tips', { enabled: true }), t.tipsDone)
                  }
                >
                  {t.tipsOn}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="nothing">
            <p>{t.none}</p>
            {add}
          </div>
        )}
      </section>
      <p className="err" role="alert">
        {error}
      </p>
      {on('stream_tools') && (
        <p className="sub">
          {t.overlay} <Link href="/studio/stream-alerts">{t.toOverlay}</Link>
        </p>
      )}
      {past.length > 0 && (
        <section className="panel" aria-labelledby="goal-past">
          <header>
            <h2 id="goal-past">{t.past}</h2>
          </header>
          <ul>
            {past.map((goal) => (
              <li key={goal.id} className="post-row goal-row">
                <span className="post-info">
                  <strong>{goal.title}</strong>
                  <small>
                    {formatPrice(goal.raised_minor, goal.currency)}{' '}
                    {t.of(formatPrice(goal.target_minor, goal.currency))} · {t.people(goal.supporters)}
                  </small>
                  <small>
                    {t.dates(
                      date(goal.starts_at),
                      date([goal.closed_at!, goal.ends_at ?? goal.closed_at!].sort()[0]!),
                    )}
                  </small>
                </span>
                <span className="refer-actions">{tools(goal)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editing && (
        <GoalForm
          goal={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            put(next);
            say(editing === 'new' ? t.started : t.saved);
            setEditing(null);
          }}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          text={t.removeText}
          action={t.removeAction}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/funding-goals/${removing.id}`);
                setItems((list) => list.filter((goal) => goal.id !== removing.id));
                say(t.removed);
              } finally {
                setRemoving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
