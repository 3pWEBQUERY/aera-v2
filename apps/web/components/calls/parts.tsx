'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { meetingTime } from '@/lib/post-time';
import type { Call } from '@/lib/types';
import { CreatorFace } from '../creator-face';
import { useLocale, useMessages } from '../i18n';

export const amountOf = ({ price }: Call) => formatPrice(price.amount_minor, price.currency);

const TONES: Record<Call['status'], string> = {
  booked: 'plan',
  completed: 'calm',
  missed: 'warn',
  canceled: 'calm',
  refunded: 'calm',
};
export function CallTag({ call }: { call: Call }) {
  const t = useMessages().calls;
  const asked = call.status === 'booked' && call.move_asked;
  return (
    <span className={`tag ${asked ? 'warn' : TONES[call.status]}`}>
      {asked ? t.moveAsked : t.status[call.status]}
    </span>
  );
}

/** Weg in den Video-Raum, sobald er offen ist. Vorher steht da, wann er öffnet. */
export function RoomLink({
  room,
  href,
  zone,
}: {
  room: { room_opens_at: string; room_closes_at: string };
  href: string;
  zone: string;
}) {
  const t = useMessages().calls;
  const locale = useLocale();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  if (now !== null && now >= Date.parse(room.room_opens_at) && now <= Date.parse(room.room_closes_at))
    // Lädt neu: Kamera und Mikrofon erlaubt der Browser nur auf der Seite des Raums selbst.
    return (
      <a className="btn primary self-start" href={href}>
        {t.enter}
      </a>
    );
  return <p suppressHydrationWarning>{t.opens(meetingTime(room.room_opens_at, zone, locale))}</p>;
}

function CallRows({
  calls,
  side,
  zone,
  label,
}: {
  calls: Call[];
  side: 'fan' | 'creator';
  zone: string;
  label: string;
}) {
  const t = useMessages().calls;
  const locale = useLocale();
  return (
    <section className="panel" aria-label={label}>
      <ul>
        {calls.map((call) => {
          const who =
            side === 'fan' ? t.fan.with(call.creator.name) : (call.fan?.display_name ?? t.studio.unnamed);
          return (
            <li className="post-row" key={call.id}>
              <Link
                className="post-open"
                href={side === 'fan' ? `/calls/${call.id}` : `/studio/calls/${call.id}`}
              >
                {side === 'fan' && <CreatorFace creator={call.creator} />}
                <span className="post-info">
                  <strong>{call.title}</strong>
                  <small suppressHydrationWarning>
                    {[meetingTime(call.starts_at, zone, locale), who, t.duration(call.minutes)].join(' · ')}
                  </small>
                </span>
                <CallTag call={call} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Bevorstehende Calls zuerst, darunter die vergangenen. */
export function CallLists({
  open,
  done,
  paged,
  older,
  side,
  zone,
  path,
}: {
  open: Call[];
  done: Call[];
  /** Es sind ältere vergangene zu sehen. */
  paged: boolean;
  older: string | null;
  side: 'fan' | 'creator';
  zone: string;
  path: string;
}) {
  const t = useMessages().calls;
  return (
    <>
      {!paged && (
        <section className="group" aria-labelledby="calls-open">
          <h2 id="calls-open">{t.open}</h2>
          {open.length ? (
            <CallRows calls={open} side={side} zone={zone} label={t.open} />
          ) : (
            <p className="sub">{side === 'fan' ? t.fan.noneOpen : t.studio.noneOpen}</p>
          )}
        </section>
      )}
      {done.length > 0 && (
        <section className="group" aria-labelledby="calls-done">
          <h2 id="calls-done">{t.done}</h2>
          <CallRows calls={done} side={side} zone={zone} label={t.done} />
        </section>
      )}
      {(older || paged) && (
        <nav className="pager" aria-label={t.done}>
          {paged && (
            <Link className="btn" href={path}>
              {t.newest}
            </Link>
          )}
          {older && (
            <Link className="btn" href={`${path}?cursor=${encodeURIComponent(older)}`}>
              {t.older}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** Angaben zum Call, rechts neben dem Stand. */
export function CallFacts({ call, zone, fan }: { call: Call; zone: string; fan?: React.ReactNode }) {
  const t = useMessages().calls;
  const locale = useLocale();
  const facts: [string, React.ReactNode][] = [
    [t.when, meetingTime(call.starts_at, zone, locale)],
    [t.length, t.duration(call.minutes)],
    [t.price, amountOf(call)],
  ];
  if (fan) facts.unshift([t.studio.fan, fan]);
  return (
    <section className="panel" aria-label={t.facts}>
      <dl className="pairs">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd suppressHydrationWarning>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Text einer Seite, von ihr selbst geschrieben. */
export const Told = ({ title, text }: { title: string; text: string | null }) =>
  text && (
    <div>
      <strong>{title}</strong>
      <p className="broadcast-text">{text}</p>
    </div>
  );
