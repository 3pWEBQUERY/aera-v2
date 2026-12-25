'use client';
import { formatLocale } from '@aera/core/translation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { LinkBooking } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';

/** Kommende Termine von der Link-Seite. */
export function LinkBookings({
  bookings,
  onChange,
}: {
  bookings: LinkBooking[];
  onChange: (change: (now: LinkBooking[]) => LinkBooking[]) => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio.bookings;
  const locale = useLocale();
  const { data, say } = useArea();
  const { run, pending, error } = useAction();
  const [canceling, setCanceling] = useState<LinkBooking | null>(null);
  const date = new Intl.DateTimeFormat(formatLocale(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: data.user.time_zone,
  });
  if (!bookings.length) return null;
  return (
    <section className="requests" aria-labelledby="link-bookings">
      <h2 id="link-bookings">{t.title}</h2>
      <ul className="blocks">
        {bookings.map((item) => (
          <li key={item.id} className="block request">
            <div>
              <strong>{date.formatRange(new Date(item.starts_at), new Date(item.ends_at))}</strong>
              <small>
                {item.title} · {item.name}
              </small>
            </div>
            {item.message && <p className="request-text">{item.message}</p>}
            <div className="request-foot">
              <a className="btn small" href={`mailto:${encodeURIComponent(item.email)}`}>
                {messages.linkSite.write}
              </a>
              <span className="sub">{item.email}</span>
              <button
                type="button"
                className="btn small quiet"
                aria-label={t.cancelLabel(item.name)}
                onClick={() => setCanceling(item)}
              >
                {t.cancel}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="err" role="alert">
        {error}
      </p>
      {canceling && (
        <Confirm
          title={t.cancelTitle}
          text={t.cancelText(canceling.name)}
          action={t.cancelAction}
          pending={pending !== null}
          onClose={() => setCanceling(null)}
          onConfirm={() =>
            void run('cancel', async () => {
              await api('POST', `/link-page/bookings/${canceling.id}/cancel`);
              onChange((now) => now.filter((item) => item.id !== canceling.id));
              say(t.canceled);
            }).then(() => setCanceling(null))
          }
        />
      )}
    </section>
  );
}
