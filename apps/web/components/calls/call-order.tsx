'use client';
import { TOPIC_MAX } from '@aera/core/calls';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { drafts } from '@/lib/drafts';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { meetingTime } from '@/lib/post-time';
import type { CallOffer, CallSlots, PublicPage } from '@/lib/types';
import { CheckoutProvider, useCheckout } from '../checkout/context';
import { useLocale, useMessages } from '../i18n';
import { Face } from '../inbox/inbox';
import { useAction } from '../use-action';
import { useOtherZone } from './device-zone';
import { SlotPicker } from './slot-picker';

interface Props {
  creator: PublicPage['creator'];
  offer: CallOffer;
  free: CallSlots;
  /** Zeitzone des Kontos. */
  zone: string;
  /** Bei Creatorn bleibt sie, wie sie ist: In ihr gelten auch ihre eigenen Zeiten. */
  zoneFixed: boolean;
  home: string;
  /** Das Konto hat schon einen Namen. */
  named: boolean;
}

/** Video-Call buchen: zuerst die Zeit, dann die Kasse (D-7). */
export function CallOrder({
  stripeKey,
  origin,
  ...props
}: Props & { stripeKey: string | null; origin: string }) {
  const router = useRouter();
  return (
    <CheckoutProvider
      creator={props.creator}
      stripeKey={stripeKey}
      origin={origin}
      onBought={() => {
        drafts.forget(props.offer.id);
        router.push('/calls');
      }}
    >
      <CallForm {...props} />
    </CheckoutProvider>
  );
}

function CallForm({ creator, offer, free, zone: own, zoneFixed, home, named }: Props) {
  const messages = useMessages();
  const { calls: t, requests } = messages;
  const locale = useLocale();
  const other = useOtherZone(own);
  const zone = (!zoneFixed && other) || own;
  const checkout = useCheckout();
  const { run, pending, error } = useAction();
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [slot, setSlot] = useState('');
  const [checked, setChecked] = useState(false);
  // Nach einer Zahlung, die ausserhalb der Seite scheiterte, steht das Thema wieder da.
  useEffect(() => setTopic(drafts.restore(offer.id)), [offer.id]);
  const price = offer.prices.find((p) => p.currency === creator.default_currency) ?? offer.prices[0]!;
  const noName = !named && !name.trim();
  const send = () => {
    setChecked(true);
    if (!slot) return document.querySelector<HTMLElement>('[name=call-time]')?.focus();
    if (noName) return document.getElementById('call-name')?.focus();
    void run('send', async () => {
      // In dieser Zeitzone stehen die Zeiten auch in den E-Mails.
      if (!named || zone !== own)
        await api('PATCH', '/me', {
          ...(!named && { display_name: name.trim() }),
          ...(zone !== own && { time_zone: zone }),
        });
      drafts.keep(offer.id, topic);
      checkout?.({
        kind: 'booking',
        id: offer.id,
        start: slot,
        topic: topic.trim() || null,
        when: meetingTime(slot, zone, locale),
        cancel_hours: free.cancel_hours,
        currency: price.currency,
        currencies: offer.prices.map((p) => p.currency),
      });
    });
  };
  return (
    <section className="panel">
      <div className="inner follow first">
        <Face name={creator.name} image={creator.avatar && imagePath(creator.avatar)} />
        <div>
          <h1>{offer.title}</h1>
          <p className="sub">{t.fan.with(creator.name)}</p>
          <p className="order-price">
            <strong>{formatPrice(price.amount_minor, price.currency)}</strong>
            {' · '}
            {t.minutes(offer.minutes)}
          </p>
          {offer.description && <p className="broadcast-text">{offer.description}</p>}
        </div>
        <form
          className="stack call-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) send();
          }}
        >
          <SlotPicker slots={free.slots} zone={zone} value={slot} onPick={setSlot} />
          {free.slots.length > 0 && (
            <>
              <p className="err" role="alert">
                {checked && !slot && t.fan.pickTime}
              </p>
              {!named && (
                <div className="field">
                  <label htmlFor="call-name">{requests.fan.yourName}</label>
                  <input
                    id="call-name"
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    onChange={({ target }) => setName(target.value)}
                    aria-invalid={checked && noName}
                    aria-describedby="call-name-hint call-name-error"
                  />
                  <small id="call-name-hint">{requests.fan.yourNameHint(creator.name)}</small>
                  <p className="err" id="call-name-error" role="alert">
                    {checked && noName && requests.fan.nameMissing}
                  </p>
                </div>
              )}
              <div className="field">
                <label htmlFor="call-topic">{t.fan.topic}</label>
                <textarea
                  id="call-topic"
                  className="area"
                  rows={3}
                  maxLength={TOPIC_MAX}
                  value={topic}
                  onChange={({ target }) => setTopic(target.value)}
                  aria-describedby="call-topic-hint"
                />
                <small id="call-topic-hint">{t.fan.topicHint(creator.name)}</small>
              </div>
              <p className="sub">
                {t.fan.policy(free.cancel_hours)} {t.fan.promise(creator.name)}
              </p>
            </>
          )}
          <p className="err" role="alert">
            {error || (!checkout && messages.errors.payments_unavailable)}
          </p>
          <div className="actions start">
            {free.slots.length > 0 && (
              <button className="btn primary" aria-disabled={pending !== null || !checkout}>
                {requests.fan.toPayment}
              </button>
            )}
            <a className="btn" href={home}>
              {requests.fan.toPage(creator.name)}
            </a>
          </div>
        </form>
      </div>
    </section>
  );
}
