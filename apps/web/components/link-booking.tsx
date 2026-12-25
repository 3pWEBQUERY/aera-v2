'use client';
import { formatLocale } from '@aera/core/translation';
import { BOOKING_DEFAULTS } from '@aera/core/booking';
import { MESSAGE_MAX, type LinkBookingInput, type LinkContent } from '@aera/core/link-page';
import { toLocal } from '@aera/core/time';
import { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Dialog } from './dialog';
import { useLocale, useMessages } from './i18n';
import { Icon } from './icons';
import { GuestField, guestErrors, type GuestError } from './link-form';
import { Trap } from './trap';
import { useAction } from './use-action';

/** Schaltfläche, die in einem Dialog freie Zeiten zeigt und eine davon bucht. */
export function BookingButton({
  id,
  creator,
  title,
  note,
  minutes = BOOKING_DEFAULTS.minutes,
  preview,
}: Omit<LinkContent<'booking'>, 'place'> & { id: string; creator: string; preview?: boolean }) {
  const t = useMessages().linkSite.booking;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="link-row"
        aria-haspopup="dialog"
        data-counts
        onClick={() => !preview && setOpen(true)}
      >
        <span className="link-pic">
          <Icon name="calendar" />
        </span>
        <span>
          <strong>{title}</strong>
          <small>{note || t.note(minutes)}</small>
        </span>
        <Icon name="right" size={16} />
      </button>
      {open && <BookingDialog id={id} creator={creator} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function BookingDialog({
  id,
  creator,
  title,
  onClose,
}: {
  id: string;
  creator: string;
  title: string;
  onClose: () => void;
}) {
  const messages = useMessages();
  const { linkSite: s } = messages;
  const t = s.booking;
  const locale = formatLocale(useLocale());
  const field = useId();
  const { run, pending, error, setError } = useAction();
  const [zone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich');
  const [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState('');
  const [step, setStep] = useState<'time' | 'person' | 'done'>('time');
  const [wrong, setWrong] = useState<GuestError[]>([]);

  const load = async () => {
    const { slots } = await api<{ slots: string[] }>('GET', `/link-blocks/${id}/slots`);
    setSlots(slots);
    setSlot('');
    setDay((old) => {
      const days = slots.map((at) => toLocal(at, zone).day);
      return days.includes(old) ? old : (days[0] ?? '');
    });
  };
  const days = [...new Set((slots ?? []).map((at) => toLocal(at, zone).day))];
  const format = (options: Intl.DateTimeFormatOptions, at: string) =>
    new Intl.DateTimeFormat(locale, options).format(new Date(at));
  const moment = (at: string) => format({ dateStyle: 'full', timeStyle: 'short', timeZone: zone }, at);

  async function book(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const missing = guestErrors(data);
    setWrong(missing);
    if (missing[0]) return form.querySelector<HTMLElement>(`[name=${missing[0]}]`)?.focus();
    let taken = false;
    await run('book', async () => {
      try {
        await api('POST', `/link-blocks/${id}/bookings`, {
          start: slot,
          name: text('name'),
          email: text('email'),
          message: text('message'),
          time_zone: zone,
          website: text('website'),
        } satisfies LinkBookingInput);
        setStep('done');
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'slot_taken') throw err;
        taken = true;
        await load();
        setStep('time');
      }
    });
    if (taken) setError(t.taken);
  }
  const failure = (
    <p className="err" role="alert">
      {error}
    </p>
  );

  if (step === 'done')
    return (
      <Dialog title={t.done} onClose={onClose}>
        <p role="status">
          <strong>{moment(slot)}</strong>
        </p>
        <p>{t.doneText(creator)}</p>
        <div className="actions">
          <button type="button" className="btn primary" autoFocus onClick={onClose}>
            {s.close}
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="stack"
        noValidate
        // Lädt beim Öffnen, damit die Zeiten nicht älter sind als der Dialog.
        ref={(form) => {
          if (form && slots === null && pending === null && !error) void run('load', load);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (step === 'person') void book(event.currentTarget);
        }}
      >
        {step === 'time' ? (
          <>
            {slots === null && !error && <p role="status">{t.loading}</p>}
            {slots?.length === 0 && <p role="status">{t.none}</p>}
            {days.length > 0 && (
              <>
                <fieldset>
                  <legend>{t.day}</legend>
                  <div className="day-list">
                    {days.map((key) => (
                      <label key={key}>
                        <input type="radio" name="day" checked={key === day} onChange={() => setDay(key)} />
                        <small>{format({ weekday: 'short', timeZone: 'UTC' }, key)}</small>
                        {format({ day: 'numeric', month: 'short', timeZone: 'UTC' }, key)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>{t.time}</legend>
                  <div className="times">
                    {slots!
                      .filter((at) => toLocal(at, zone).day === day)
                      .map((at) => (
                        <button
                          key={at}
                          type="button"
                          className="btn"
                          onClick={() => {
                            setError('');
                            setSlot(at);
                            setStep('person');
                          }}
                        >
                          {toLocal(at, zone).time}
                        </button>
                      ))}
                  </div>
                </fieldset>
                <p className="sub">{t.zone(zone)}</p>
              </>
            )}
            {failure}
            <div className="actions">
              <button type="button" className="btn" onClick={onClose}>
                {messages.area.cancel}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              <strong>{moment(slot)}</strong>
            </p>
            <GuestField
              id={field}
              wrong={wrong}
              name="name"
              label={s.formName}
              autoComplete="name"
              autoFocus
            />
            <GuestField
              id={field}
              wrong={wrong}
              name="email"
              label={s.networks.email}
              type="email"
              autoComplete="email"
              maxLength={200}
            />
            <GuestField
              id={field}
              wrong={wrong}
              name="message"
              label={t.message}
              maxLength={MESSAGE_MAX}
              lines={3}
            />
            <Trap />
            <p className="sub">{s.formPrivacy(creator)}</p>
            {failure}
            <div className="actions">
              <button type="button" className="btn" onClick={() => setStep('time')}>
                {t.back}
              </button>
              <button className="btn primary" aria-disabled={pending !== null}>
                {t.book}
              </button>
            </div>
          </>
        )}
      </form>
    </Dialog>
  );
}
