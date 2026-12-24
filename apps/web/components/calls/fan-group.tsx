'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { meetingTime } from '@/lib/post-time';
import type { GroupSession } from '@/lib/types';
import { Confirm } from '../area/sheet';
import { CheckoutProvider, useCheckout } from '../checkout/context';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { GroupTag } from './group-lists';
import { RoomLink, Told } from './parts';

interface Props {
  session: GroupSession;
  zone: string;
  /** Das Konto hat schon einen Namen. */
  named: boolean;
  /** Seite des Creators. */
  home: string;
}

/** Eine Gruppen-Session für den Fan: Platz kaufen, hinein oder absagen (D-8). */
export function FanGroup({
  stripeKey,
  origin,
  ...props
}: Props & { stripeKey: string | null; origin: string }) {
  const t = useMessages().groups.fan;
  const router = useRouter();
  const { session } = props;
  const booked = session.seat?.status === 'booked';
  // Nach einer Absage lässt sich wieder ein Platz kaufen, solange die Session ansteht.
  const again = session.seat?.status === 'canceled' && session.seat.canceled_by !== 'creator';
  const sells = session.status === 'published' && (!session.seat || again);
  return (
    <div className="member">
      <div className="stack">
        {session.seat && <Seat session={session} zone={props.zone} />}
        {sells && (
          <CheckoutProvider
            creator={session.creator}
            stripeKey={stripeKey}
            origin={origin}
            onBought={() => router.refresh()}
          >
            <Offer {...props} again={again} />
          </CheckoutProvider>
        )}
        {!session.seat && !sells && <p>{t.closed}</p>}
      </div>
      <Facts session={session} zone={props.zone} booked={booked} />
    </div>
  );
}

function Facts({ session, zone, booked }: { session: GroupSession; zone: string; booked: boolean }) {
  const { calls, groups: t } = useMessages();
  const locale = useLocale();
  const price =
    (booked && session.seat?.price) ||
    (session.prices.find((p) => p.currency === session.creator.default_currency) ?? session.prices[0]);
  const facts = [
    [calls.when, meetingTime(session.starts_at, zone, locale)],
    [calls.length, calls.duration(session.minutes)],
    [t.seats, t.taken(session.seats - session.seats_left, session.seats)],
    ...(price ? [[calls.price, formatPrice(price.amount_minor, price.currency)]] : []),
  ] as [string, string][];
  return (
    <section className="panel" aria-label={calls.facts}>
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

function Seat({ session, zone }: { session: GroupSession; zone: string }) {
  const { calls, groups } = useMessages();
  const t = groups.fan;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const { creator } = session;
  const seat = session.seat!;
  const text =
    seat.status === 'booked'
      ? seat.can_leave
        ? t.freeUntil(meetingTime(seat.free_until, zone, locale))
        : t.tooLate
      : seat.status === 'missed'
        ? t.text.missed(creator.name)
        : seat.status === 'canceled'
          ? seat.canceled_by === 'fan'
            ? t.text.canceledByFan
            : seat.canceled_by === 'creator'
              ? t.text.canceledByCreator(creator.name)
              : t.text.taken
          : t.text[seat.status];
  return (
    <section className="panel" aria-label={calls.state}>
      <div className="inner">
        <div className="between">
          <strong>{calls.fan.with(creator.name)}</strong>
          <GroupTag session={session} />
        </div>
        {seat.status === 'booked' && (
          <RoomLink room={session} href={`/calls/gruppe/${session.id}/raum`} zone={zone} />
        )}
        <p suppressHydrationWarning>{text}</p>
        <Told title={calls.note} text={session.note} />
        {seat.status === 'booked' && (
          <>
            {session.description && <p className="broadcast-text">{session.description}</p>}
            <p className="sub">{t.seen}</p>
          </>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        {seat.can_leave && (
          <div className="actions start">
            <button type="button" className="btn quiet" onClick={() => setAsking(true)}>
              {t.cancel}
            </button>
          </div>
        )}
      </div>
      {asking && (
        <Confirm
          title={t.cancelTitle}
          text={t.cancelText(formatPrice(seat.price.amount_minor, seat.price.currency))}
          action={t.cancel}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            void run('leave', async () => {
              await api('POST', `/group-sessions/${session.id}/leave`);
              router.refresh();
            }).then(() => setAsking(false))
          }
        />
      )}
    </section>
  );
}

function Offer({ session, zone, named, home, again }: Props & { again: boolean }) {
  const { calls, groups, requests, errors } = useMessages();
  const t = groups.fan;
  const locale = useLocale();
  const checkout = useCheckout();
  const { run, pending, error } = useAction();
  const [name, setName] = useState('');
  const [checked, setChecked] = useState(false);
  const { creator, prices } = session;
  const price = prices.find((p) => p.currency === creator.default_currency) ?? prices[0];
  if (!price) return <p>{t.closed}</p>;
  const noName = !named && !name.trim();
  const free = session.seats_left > 0;
  const send = () => {
    setChecked(true);
    if (noName) return document.getElementById('group-name')?.focus();
    void run('send', async () => {
      if (!named) await api('PATCH', '/me', { display_name: name.trim() });
      checkout?.({
        kind: 'group_session',
        id: session.id,
        when: meetingTime(session.starts_at, zone, locale),
        cancel_hours: session.cancel_hours,
        currency: price.currency,
        currencies: prices.map((p) => p.currency),
      });
    });
  };
  return (
    <section className="panel" aria-label={t.book}>
      <form
        className="inner"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && free) send();
        }}
      >
        <div className="between">
          <strong>{again ? t.rebook : calls.fan.with(creator.name)}</strong>
          <span className={free ? 'tag plan' : 'tag calm'}>
            {groups.left(session.seats_left, session.seats)}
          </span>
        </div>
        {session.description && <p className="broadcast-text">{session.description}</p>}
        {free ? (
          <>
            {!named && (
              <div className="field">
                <label htmlFor="group-name">{requests.fan.yourName}</label>
                <input
                  id="group-name"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChange={({ target }) => setName(target.value)}
                  aria-invalid={checked && noName}
                  aria-describedby="group-name-hint group-name-error"
                />
                <small id="group-name-hint">{t.nameHint}</small>
                <p className="err" id="group-name-error" role="alert">
                  {checked && noName && requests.fan.nameMissing}
                </p>
              </div>
            )}
            <p className="sub">
              {t.policy(session.cancel_hours)} {calls.fan.promise(creator.name)}
            </p>
            <p className="sub">{t.seen}</p>
          </>
        ) : (
          <p>{t.sold}</p>
        )}
        <p className="err" role="alert">
          {error || (free && !checkout && errors.payments_unavailable)}
        </p>
        <div className="actions start">
          {free && (
            <button className="btn primary" aria-disabled={pending !== null || !checkout}>
              {requests.fan.toPayment}
            </button>
          )}
          <a className="btn" href={home}>
            {requests.fan.toPage(creator.name)}
          </a>
        </div>
      </form>
    </section>
  );
}
