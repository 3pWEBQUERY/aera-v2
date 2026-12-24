'use client';
import { BOOKING_AHEAD, BOOKING_GAPS, BOOKING_NOTICE, HOURS_MAX } from '@aera/core/booking';
import { CANCEL_HOURS } from '@aera/core/calls';
import { useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import type { CallHours, CallSettings } from '@/lib/types';
import { useArea } from '../area/area';
import { useOtherZone } from '../calls/device-zone';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { CallTabs } from './calls';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

const byTime = (a: CallHours, b: CallHours) => a.weekday - b.weekday || a.from.localeCompare(b.from);
const wrongHours = ({ from, to }: CallHours) => !from || !to || to <= from;

/** Zeiten, Regeln und Kalenderabgleich für Video-Calls (D-7). */
export function CallTimes({ settings: first }: { settings: CallSettings }) {
  const [settings, setSettings] = useState(first);
  return (
    <Shell view="calls">
      <FeatureOff feature="inbox" />
      <CallTabs here="hours" />
      <Zone zone={settings.time_zone} onSaved={(time_zone) => setSettings({ ...settings, time_zone })} />
      <Rules settings={settings} onSaved={setSettings} />
      <Calendar settings={settings} onSaved={setSettings} />
      <Feed active={settings.feed_active} />
    </Shell>
  );
}

/** Wer umzieht oder reist, steht sonst mit falschen Zeiten da. */
function Zone({ zone, onSaved }: { zone: string; onSaved: (zone: string) => void }) {
  const t = useMessages().calls.times;
  const { refresh } = useArea();
  const { run, pending, error } = useAction();
  const other = useOtherZone(zone);
  if (!other) return null;
  return (
    <div className="notice between">
      <span>
        {t.otherZone(other, zone)}
        {error && ` ${error}`}
      </span>
      <button
        type="button"
        className="btn small"
        aria-disabled={pending !== null}
        onClick={() =>
          void run('zone', async () => {
            await api('PATCH', '/me', { time_zone: other });
            onSaved(other);
            refresh();
          })
        }
      >
        {t.useZone}
      </button>
    </div>
  );
}

function Rules({ settings, onSaved }: { settings: CallSettings; onSaved: (next: CallSettings) => void }) {
  const { calls, linkStudio } = useMessages();
  const t = calls.times;
  const { say } = useArea();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState(settings);
  const [checked, setChecked] = useState(false);
  const { hours } = form;
  const change = (part: Partial<CallSettings>) => setForm((old) => ({ ...old, ...part }));
  const edit = (item: CallHours, part: Partial<CallHours>) =>
    change({ hours: hours.map((other) => (other === item ? { ...item, ...part } : other)) });
  const awayWrong = Boolean(form.away_from && form.away_until && form.away_until < form.away_from);
  const save = () => {
    setChecked(true);
    const bad = hours.find(wrongHours);
    if (bad) {
      const n = hours.filter(({ weekday }) => weekday === bad.weekday).indexOf(bad);
      return document.getElementById(`until-${bad.weekday}-${n}`)?.focus();
    }
    if (awayWrong) return document.getElementById('away-until')?.focus();
    void run('save', async () => {
      const next = await api<CallSettings>('PUT', '/booking-settings', {
        hours: [...hours].sort(byTime),
        gap_minutes: form.gap_minutes,
        notice_hours: form.notice_hours,
        ahead_days: form.ahead_days,
        cancel_hours: form.cancel_hours,
        away_from: form.away_from,
        away_until: form.away_until,
      });
      setForm(next);
      onSaved(next);
      setChecked(false);
      say(t.saved);
    });
  };
  const choices = [
    ['gap_minutes', BOOKING_GAPS, t.gap],
    ['notice_hours', BOOKING_NOTICE, t.notice],
    ['ahead_days', BOOKING_AHEAD, t.ahead],
    ['cancel_hours', CANCEL_HOURS, t.cancel],
  ] as const;
  return (
    <form
      className="panel"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) save();
      }}
    >
      <div className="inner">
        <div>
          <h2>{t.week}</h2>
          <p className="sub">{t.weekText(settings.time_zone)}</p>
        </div>
        <ul className="week">
          {linkStudio.weekdays.map((day, i) => {
            const weekday = i + 1;
            const windows = hours.filter((item) => item.weekday === weekday);
            return (
              <li key={day}>
                <strong>{day}</strong>
                <div className="stack">
                  {!windows.length && <span className="sub">{t.free}</span>}
                  {windows.map((item, n) => {
                    const wrong = checked && wrongHours(item);
                    return (
                      <div key={n}>
                        <div className="window">
                          <input
                            type="time"
                            aria-label={t.from(day, n)}
                            value={item.from}
                            onChange={({ target }) => edit(item, { from: target.value })}
                          />
                          <span aria-hidden="true">{t.until}</span>
                          <input
                            id={`until-${weekday}-${n}`}
                            type="time"
                            aria-label={t.to(day, n)}
                            aria-invalid={wrong}
                            aria-describedby={wrong ? `hours-${weekday}-${n}` : undefined}
                            value={item.to}
                            onChange={({ target }) => edit(item, { to: target.value })}
                          />
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t.remove(day)}
                            onClick={() => {
                              change({ hours: hours.filter((other) => other !== item) });
                              document.getElementById(`add-${weekday}`)?.focus();
                            }}
                          >
                            <Icon name="trash" size={18} />
                          </button>
                        </div>
                        {wrong && (
                          <p className="err" id={`hours-${weekday}-${n}`}>
                            {t.wrong}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  id={`add-${weekday}`}
                  className="icon-btn"
                  aria-label={t.add(day)}
                  aria-disabled={hours.length >= HOURS_MAX}
                  onClick={() => {
                    if (hours.length >= HOURS_MAX) return;
                    // Das zweite Fenster beginnt nach dem ersten.
                    const blank = windows.length
                      ? { from: '18:00', to: '20:00' }
                      : { from: '09:00', to: '12:00' };
                    change({ hours: [...hours, { weekday, ...blank }] });
                  }}
                >
                  <Icon name="plus" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="inner">
        <h2>{t.rules}</h2>
        <div className="two">
          {choices.map(([key, values, { label, value }]) => (
            <div className="field" key={key}>
              <label htmlFor={key}>{label}</label>
              <select
                id={key}
                value={form[key]}
                aria-describedby={key === 'cancel_hours' ? 'cancel-hint' : undefined}
                onChange={({ target }) => change({ [key]: Number(target.value) })}
              >
                {values.map((n) => (
                  <option key={n} value={n}>
                    {value(n)}
                  </option>
                ))}
              </select>
              {key === 'cancel_hours' && <small id="cancel-hint">{t.cancel.hint}</small>}
            </div>
          ))}
        </div>
        <fieldset>
          <legend>{t.away}</legend>
          <div className="two">
            <div className="field">
              <label htmlFor="away-from">{t.awayFrom}</label>
              <input
                id="away-from"
                type="date"
                value={form.away_from ?? ''}
                onChange={({ target }) => change({ away_from: target.value || null })}
              />
            </div>
            <div className="field">
              <label htmlFor="away-until">{t.awayUntil}</label>
              <input
                id="away-until"
                type="date"
                value={form.away_until ?? ''}
                aria-invalid={checked && awayWrong}
                aria-describedby="away-error"
                onChange={({ target }) => change({ away_until: target.value || null })}
              />
              <p className="err" id="away-error">
                {checked && awayWrong && t.wrong}
              </p>
            </div>
          </div>
        </fieldset>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </div>
    </form>
  );
}

function Calendar({ settings, onSaved }: { settings: CallSettings; onSaved: (next: CallSettings) => void }) {
  const t = useMessages().calls.times;
  const locale = useLocale();
  const { say } = useArea();
  const { run, pending, error } = useAction();
  const [url, setUrl] = useState('');
  const [wrong, setWrong] = useState(false);
  const { calendar } = settings;
  const save = (next: string | null) =>
    run('calendar', async () => {
      onSaved(await api<CallSettings>('PUT', '/booking-settings/calendar', { url: next }));
      setUrl('');
      say(next ? t.connected : t.disconnected);
    });
  return (
    <section className="panel" aria-labelledby="own-calendar">
      <header>
        <h2 id="own-calendar">{t.calendar}</h2>
        <p className="sub">{t.calendarText}</p>
      </header>
      {calendar ? (
        <div className="inner">
          <div className="between">
            <span>
              <strong>{calendar.host}</strong>
              <br />
              <span className={calendar.status === 'failed' ? 'err' : 'sub'} suppressHydrationWarning>
                {calendar.status === 'ok'
                  ? t.calendarStatus.ok(postTime(calendar.synced_at!, settings.time_zone, locale))
                  : t.calendarStatus[calendar.status]}
              </span>
            </span>
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() => void save(null)}
            >
              {t.disconnect}
            </button>
          </div>
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      ) : (
        <form
          className="inner"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const good = /^(https|webcals?):\/\/\S+\.\S+/i.test(url.trim());
            setWrong(!good);
            if (!good) return document.getElementById('calendar-url')?.focus();
            void save(url.trim());
          }}
        >
          <div className="field">
            <label htmlFor="calendar-url">{t.calendarUrl}</label>
            <input
              id="calendar-url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={2000}
              value={url}
              onChange={({ target }) => {
                setWrong(false);
                setUrl(target.value);
              }}
              aria-invalid={wrong}
              aria-describedby="calendar-hint calendar-error"
            />
            <small id="calendar-hint">{t.calendarHint}</small>
            <p className="err" id="calendar-error" role="alert">
              {wrong ? t.calendarWrong : error}
            </p>
          </div>
          <div className="actions">
            <button className="btn" aria-disabled={pending !== null}>
              {t.connect}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Feed({ active: first }: { active: boolean }) {
  const { calls, area } = useMessages();
  const t = calls.times;
  const { say } = useArea();
  const { run, pending, error } = useAction();
  const [active, setActive] = useState(first);
  const [url, setUrl] = useState('');
  return (
    <section className="panel" aria-labelledby="feed">
      <header>
        <h2 id="feed">{t.feed}</h2>
        <p className="sub">{t.feedText}</p>
      </header>
      <div className="inner">
        {url ? (
          <div className="field">
            <label htmlFor="feed-url">{t.feedUrl}</label>
            <input
              id="feed-url"
              readOnly
              value={url}
              aria-describedby="feed-hint"
              onFocus={({ target }) => target.select()}
            />
            <small id="feed-hint">{t.feedOnce}</small>
          </div>
        ) : (
          active && <p>{t.feedActive}</p>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          {url && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                navigator.clipboard.writeText(url).then(
                  () => say(area.copied),
                  () => say(area.copyFailed(url)),
                )
              }
            >
              <Icon name="copy" size={18} />
              {t.feedCopy}
            </button>
          )}
          {!url && (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() =>
                void run('create', async () => {
                  setUrl((await api<{ url: string }>('POST', '/booking-settings/feed')).url);
                  setActive(true);
                })
              }
            >
              {active ? t.feedRenew : t.feedCreate}
            </button>
          )}
          {active && (
            <button
              type="button"
              className="btn quiet"
              aria-disabled={pending !== null}
              onClick={() =>
                void run('stop', async () => {
                  await api('DELETE', '/booking-settings/feed');
                  setUrl('');
                  setActive(false);
                  say(t.feedStopped);
                })
              }
            >
              {t.feedStop}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
