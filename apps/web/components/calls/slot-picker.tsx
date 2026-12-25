'use client';
import { formatLocale } from '@aera/core/translation';
import { toLocal } from '@aera/core/time';
import { useState } from 'react';
import { useLocale, useMessages } from '../i18n';

/** Freie Zeiten nach Tagen. Gewählt ist genau eine. */
export function SlotPicker({
  slots,
  zone,
  value,
  onPick,
}: {
  slots: string[];
  zone: string;
  value: string;
  onPick: (slot: string) => void;
}) {
  const t = useMessages().calls;
  const locale = formatLocale(useLocale());
  const [chosen, setChosen] = useState('');
  const days = [...new Set(slots.map((at) => toLocal(at, zone).day))];
  const day = days.includes(chosen) ? chosen : value ? toLocal(value, zone).day : days[0];
  const format = (options: Intl.DateTimeFormatOptions, at: string) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(at));
  if (!slots.length) return <p role="status">{t.noSlots}</p>;
  return (
    <>
      <fieldset>
        <legend>{t.day}</legend>
        <div className="day-list">
          {days.map((key) => (
            <label key={key}>
              <input type="radio" name="call-day" checked={key === day} onChange={() => setChosen(key)} />
              <small>{format({ weekday: 'short' }, key)}</small>
              {format({ day: 'numeric', month: 'short' }, key)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.time}</legend>
        <div className="day-list wrap">
          {slots
            .filter((at) => toLocal(at, zone).day === day)
            .map((at) => (
              <label key={at}>
                <input type="radio" name="call-time" checked={at === value} onChange={() => onPick(at)} />
                {toLocal(at, zone).time}
              </label>
            ))}
        </div>
      </fieldset>
      <p className="sub">{t.zone(zone)}</p>
    </>
  );
}
