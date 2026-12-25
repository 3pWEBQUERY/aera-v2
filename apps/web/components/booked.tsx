'use client';
import { formatLocale } from '@aera/core/translation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/messages';
import type { BookedView } from '@/lib/types';
import { useLocale, useMessages } from './i18n';
import { useAction } from './use-action';

/** Seite hinter dem Link in der E-Mail zum Termin. Erst der Knopf sagt ab, denn Virenfilter öffnen Links von selbst. */
export function Booked() {
  const messages = useMessages();
  const t = messages.linkSite.booking;
  const locale = formatLocale(useLocale());
  const { run, pending, error } = useAction();
  const [booking, setBooking] = useState<BookedView | null>(null);
  const [failed, setFailed] = useState('');
  // Das Token steht hinter # und erreicht so keinen Server-Log.
  const token = () => location.hash.slice(1) || '-';
  useEffect(() => {
    api<BookedView>('POST', '/link-bookings/view', { token: token() }).then(setBooking, (err) =>
      setFailed(err instanceof ApiError ? err.code : 'internal_error'),
    );
  }, []);

  if (failed)
    return (
      <>
        <h1>{t.missing}</h1>
        <p className="lead">{failed === 'not_found' ? t.missingText : errorText(messages, failed)}</p>
      </>
    );
  if (!booking) return <p role="status">{messages.linkSite.loading}</p>;
  const { creator_name, title, starts_at, time_zone, status } = booking;
  if (status === 'canceled')
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {t.canceled}
        </h1>
        <p className="lead">{t.canceledText}</p>
      </>
    );
  return (
    <>
      <h1>{status === 'past' ? t.past : t.withName(creator_name)}</h1>
      <p className="lead">
        {title}
        <br />
        {new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: time_zone,
          timeZoneName: 'short',
        }).format(new Date(starts_at))}
      </p>
      {status === 'booked' && (
        <div className="stack">
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() =>
              run('cancel', async () => {
                await api('POST', '/link-bookings/cancel', { token: token() });
                setBooking({ ...booking, status: 'canceled' });
              })
            }
          >
            {t.cancel}
          </button>
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      )}
    </>
  );
}
