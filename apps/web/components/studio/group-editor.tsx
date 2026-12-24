'use client';
import { CALL_DEFAULTS, CANCEL_HOURS } from '@aera/core/calls';
import { SEATS_MAX, SEATS_MIN, SESSION_AHEAD_DAYS, SESSION_MINUTES } from '@aera/core/group-sessions';
import { fromLocal, toLocal } from '@aera/core/time';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { GroupSession } from '@/lib/types';
import { useArea } from '../area/area';
import { PriceField } from '../area/offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from '../area/other-prices';
import { inRange } from '../area/price-range';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { CallTabs, GROUPS } from './calls';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Gruppen-Session planen: Zeit, Plätze und Preis (D-8). Mit verkauften Plätzen stehen Zeit und Dauer fest. */
export function GroupEditor({ session }: { session?: GroupSession }) {
  const { calls, groups, area, onboarding } = useMessages();
  const t = groups.studio;
  const { data, say, refresh } = useArea();
  const router = useRouter();
  const main = data.creator.default_currency;
  const zone = data.user.time_zone;
  const paid = data.payout.status === 'active';
  const adult = data.guardian === 'not_required';
  const taken = session ? session.seats - session.seats_left : 0;
  const locked = taken > 0;
  const own = session?.prices.find((price) => price.currency === main);
  const [form, setForm] = useState({
    title: session?.title ?? '',
    description: session?.description ?? '',
    ...(session ? toLocal(session.starts_at, zone) : { day: '', time: '' }),
    minutes: session?.minutes ?? 60,
    seats: session?.seats ?? SEATS_MAX,
    cancel: session?.cancel_hours ?? CALL_DEFAULTS.cancel_hours,
    price: own ? priceText(own.amount_minor) : '',
    published: session ? session.status === 'published' : paid,
  });
  const [others, setOthers] = useState(() =>
    otherPriceForm(
      (session?.prices ?? []).map((p) => ({ ...p, model: 'fixed', billing_interval: 'once' })),
      main,
    ),
  );
  const [errors, setErrors] = useState<{ title?: string; time?: string; price?: string }>({});
  const [wrong, setWrong] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { run, pending, error } = useAction();
  const changed = () => {
    setDirty(true);
    setErrors({});
    setWrong([]);
  };
  const set = (next: Partial<typeof form>) => {
    changed();
    setForm({ ...form, ...next });
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const back = session ? `${GROUPS}/${session.id}` : GROUPS;
  const leave = (to = back) => {
    setDirty(false);
    router.push(to);
    refresh();
  };
  const timeError = (at: Date | null) => {
    if (!at) return t.timeMissing;
    // Auch ein Entwurf hat eine Zeit, sie darf aber schon vorbei sein.
    if (!form.published || locked) return undefined;
    if (at.getTime() <= Date.now()) return t.timePast;
    return at.getTime() > Date.now() + SESSION_AHEAD_DAYS * 86_400_000 ? t.timeFar : undefined;
  };
  const save = () => {
    const amount = parsePrice(form.price);
    const other = readOtherPrices(others);
    const at = form.day && form.time ? fromLocal(form.day, form.time, zone) : null;
    const found = {
      title: form.title.trim() ? undefined : t.nameMissing,
      time: timeError(at),
      // Ein Entwurf darf noch ohne Preis sein.
      price: inRange(amount) || (!form.published && !form.price.trim()) ? undefined : onboarding.priceInvalid,
    };
    setErrors(found);
    setWrong(other.wrong);
    const first = found.title
      ? 'group-title'
      : found.time
        ? form.day
          ? 'group-time'
          : 'group-day'
        : found.price
          ? 'group-price'
          : other.wrong[0];
    if (first) return document.getElementById(first)?.focus();
    void run('save', async () => {
      const body = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        starts_at: locked ? session!.starts_at : at!.toISOString(),
        minutes: form.minutes,
        seats: form.seats,
        cancel_hours: form.cancel,
        prices: [
          ...(inRange(amount) ? [{ currency: main, amount_minor: amount }] : []),
          ...other.prices.map(({ currency, amount_minor }) => ({ currency, amount_minor })),
        ],
        published: form.published,
      };
      const { id } = await (session
        ? api<GroupSession>('PUT', `/group-sessions/${session.id}`, body)
        : api<GroupSession>('POST', '/group-sessions', body));
      say(t.saved);
      leave(`${GROUPS}/${id}`);
    });
  };
  const moment = {
    'aria-invalid': Boolean(errors.time),
    'aria-describedby': 'group-time-error group-zone',
    disabled: locked,
  };
  const pick = (
    id: string,
    label: string,
    value: number,
    values: readonly number[],
    name: (n: number) => string,
    onPick: (n: number) => void,
    more: React.SelectHTMLAttributes<HTMLSelectElement> = {},
  ) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={({ target }) => onPick(Number(target.value))} {...more}>
        {values.map((n) => (
          <option key={n} value={n}>
            {name(n)}
          </option>
        ))}
      </select>
      {more['aria-describedby'] && <small id={more['aria-describedby']}>{t.seatsHint}</small>}
    </div>
  );
  if (!adult)
    return (
      <Shell view="calls" title={t.create} back={{ href: GROUPS, label: groups.title }}>
        <CallTabs here="groups" />
        <p>{calls.studio.minor}</p>
      </Shell>
    );
  return (
    <Shell
      view="calls"
      title={session ? t.edit : t.create}
      back={{ href: back, label: session?.title ?? groups.title }}
    >
      <FeatureOff feature="inbox" />
      <form
        className="panel broadcast-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        <div className="inner">
          {locked && <p className="notice">{t.locked}</p>}
          <div className="field">
            <label htmlFor="group-title">{t.name}</label>
            <input
              id="group-title"
              maxLength={80}
              autoComplete="off"
              value={form.title}
              onChange={({ target }) => set({ title: target.value })}
              aria-invalid={Boolean(errors.title)}
              aria-describedby="group-title-hint group-title-error"
            />
            <small id="group-title-hint">{t.nameHint}</small>
            <p className="err" id="group-title-error">
              {errors.title}
            </p>
          </div>
          <div className="field">
            <label htmlFor="group-description">{t.description}</label>
            <textarea
              id="group-description"
              rows={3}
              maxLength={1000}
              value={form.description}
              onChange={({ target }) => set({ description: target.value })}
              aria-describedby="group-description-hint"
            />
            <small id="group-description-hint">{t.descriptionHint}</small>
          </div>
          <div className="moment">
            <div className="field">
              <label htmlFor="group-day">{t.day}</label>
              <input
                id="group-day"
                type="date"
                value={form.day}
                onChange={({ target }) => set({ day: target.value })}
                {...moment}
              />
            </div>
            <div className="field">
              <label htmlFor="group-time">{t.time}</label>
              <input
                id="group-time"
                type="time"
                value={form.time}
                onChange={({ target }) => set({ time: target.value })}
                {...moment}
              />
            </div>
          </div>
          <p className="err" id="group-time-error">
            {errors.time}
          </p>
          <p className="sub" id="group-zone">
            {t.zone(zone)}
          </p>
          {pick(
            'group-minutes',
            t.minutes,
            form.minutes,
            SESSION_MINUTES,
            calls.duration,
            (minutes) => set({ minutes }),
            { disabled: locked },
          )}
          {pick(
            'group-seats',
            groups.seats,
            form.seats,
            range(Math.max(SEATS_MIN, taken), SEATS_MAX),
            String,
            (seats) => set({ seats }),
            { 'aria-describedby': 'group-seats-hint' },
          )}
          {pick('group-cancel', t.cancelHours, form.cancel, CANCEL_HOURS, t.before, (cancel) =>
            set({ cancel }),
          )}
          <PriceField
            id="group-price"
            label={t.price}
            currency={main}
            value={form.price}
            error={errors.price}
            onChange={(price) => set({ price })}
          />
          <OtherPrices
            value={others}
            main={{ price: form.price, suggested: '' }}
            wrong={wrong}
            onChange={(next) => {
              changed();
              setOthers(next);
            }}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={form.published}
              disabled={locked || (!paid && !form.published)}
              onChange={({ target }) => set({ published: target.checked })}
            />
            <span>
              <strong>{t.publish}</strong>
              <small>{paid ? t.publishText : t.publishPayout}</small>
            </span>
          </label>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => (dirty ? setLeaving(true) : leave())}>
              {area.cancel}
            </button>
            <button className="btn primary" aria-disabled={pending !== null}>
              {t.save}
            </button>
          </div>
        </div>
      </form>
      {leaving && (
        <Confirm
          title={area.editor.discardTitle}
          text={area.editor.discardText}
          action={area.editor.discard}
          pending={false}
          onClose={() => setLeaving(false)}
          onConfirm={() => leave()}
        />
      )}
    </Shell>
  );
}
