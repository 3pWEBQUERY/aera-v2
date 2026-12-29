'use client';
import { ANSWER_MAX, answerLink } from '@aera/core/requests';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { drafts } from '@/lib/drafts';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { PublicPage, RequestOffer } from '@/lib/types';
import { CheckoutProvider, useCheckout } from '../checkout/context';
import { useLocale, useMessages } from '../i18n';
import { sponsorCopy } from '@/lib/sponsor-copy';
import type { SponsorBooking } from '@aera/core/market';
import { Face } from '../inbox/inbox';
import { useAction } from '../use-action';

interface Props {
  creator: PublicPage['creator'];
  offer: RequestOffer;
  home: string;
  /** Das Konto hat schon einen Namen. */
  named: boolean;
  currency?: string;
  booking?: { intent: SponsorBooking; campaign: string; title: string };
}

/** Bestellung einer Wunsch-Anfrage: zuerst die Fragen des Creators, dann die Kasse (D-6). */
export function RequestOrder({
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
        router.push(
          props.booking
            ? '/kooperationen?kampagne=' +
                props.booking.campaign +
                '&beitrag=' +
                props.booking.intent.proposal +
                '#dialog'
            : '/anfragen',
        );
      }}
    >
      <RequestForm {...props} />
    </CheckoutProvider>
  );
}

function RequestForm({ creator, offer, home, named, currency, booking }: Props) {
  const copy = sponsorCopy(useLocale());
  const messages = useMessages();
  const t = messages.requests.fan;
  const checkout = useCheckout();
  const { run, pending, error } = useAction();
  const [name, setName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  // Nach einer Zahlung, die ausserhalb der Seite scheiterte, stehen die Antworten wieder da.
  useEffect(() => {
    const kept = drafts.restore(offer.id);
    if (kept) setAnswers(JSON.parse(kept) as Record<string, string>);
  }, [offer.id]);
  const price =
    offer.prices.find((p) => p.currency === (currency ?? creator.default_currency)) ?? offer.prices[0]!;

  const wrong = (field: RequestOffer['fields'][number]) => {
    const value = answers[field.id]?.trim();
    if (!value) return field.required ? t.missing : '';
    return field.type === 'link' && !answerLink(value) ? t.linkInvalid : '';
  };
  const noName = !named && !name.trim();
  const send = () => {
    setChecked(true);
    const bad = offer.fields.find(wrong);
    if (noName || bad) return document.getElementById(noName ? 'request-name' : `answer-${bad!.id}`)?.focus();
    void run('send', async () => {
      if (!named) await api('PATCH', '/me', { display_name: name.trim() });
      drafts.keep(offer.id, JSON.stringify(answers));
      checkout?.({
        kind: 'request',
        id: offer.id,
        answers: Object.fromEntries(
          offer.fields.map(({ id }) => [id, answers[id]?.trim() ?? '']).filter(([, value]) => value),
        ),
        days: offer.delivery_days,
        currency: price.currency,
        partnership: booking?.intent,
        currencies: booking ? [price.currency] : offer.prices.map((p) => p.currency),
      });
    });
  };
  return (
    <section className="panel">
      <div className="inner follow first">
        <Face name={creator.name} image={creator.avatar && imagePath(creator.avatar)} />
        <div>
          <h1>{offer.title}</h1>
          {booking && (
            <p>
              <strong>
                {booking.title} · {copy('month')} {booking.intent.period}
              </strong>
              <br />
              {copy('auto')}
            </p>
          )}
          <p className="sub">{t.from(creator.name)}</p>
          <p className="order-price">
            <strong>{formatPrice(price.amount_minor, price.currency)}</strong>
            {' · '}
            {messages.requests.days(offer.delivery_days)}
          </p>
          {offer.description && <p className="broadcast-text">{offer.description}</p>}
        </div>
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) send();
          }}
        >
          {!named && (
            <div className="field">
              <label htmlFor="request-name">{t.yourName}</label>
              <input
                id="request-name"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={({ target }) => setName(target.value)}
                aria-invalid={checked && noName}
                aria-describedby="request-name-hint request-name-error"
              />
              <small id="request-name-hint">{t.yourNameHint(creator.name)}</small>
              <p className="err" id="request-name-error" role="alert">
                {checked && noName && t.nameMissing}
              </p>
            </div>
          )}
          {offer.fields.map((field) => {
            const id = `answer-${field.id}`;
            const problem = checked ? wrong(field) : '';
            const shared = {
              id,
              maxLength: ANSWER_MAX,
              value: answers[field.id] ?? '',
              'aria-required': field.required,
              'aria-invalid': Boolean(problem),
              'aria-describedby': field.type === 'link' ? `${id}-hint ${id}-error` : `${id}-error`,
              onChange: ({ target }: { target: { value: string } }) =>
                setAnswers((old) => ({ ...old, [field.id]: target.value })),
            };
            return (
              <div className="field" key={field.id}>
                <label htmlFor={id}>{field.required ? field.label : t.optional(field.label)}</label>
                {field.type === 'long' ? (
                  <textarea className="area" rows={4} {...shared} />
                ) : (
                  <input
                    {...shared}
                    autoComplete="off"
                    {...(field.type === 'link' && { inputMode: 'url' as const, placeholder: 'https://' })}
                  />
                )}
                {field.type === 'link' && <small id={`${id}-hint`}>{t.linkHint}</small>}
                <p className="err" id={`${id}-error`} role="alert">
                  {problem}
                </p>
              </div>
            );
          })}
          <p className="sub">{t.files(creator.name)}</p>
          <p className="err" role="alert">
            {error || (!checkout && messages.errors.payments_unavailable)}
          </p>
          <div className="actions start">
            <button className="btn primary" aria-disabled={pending !== null || !checkout}>
              {t.toPayment}
            </button>
            <a className="btn" href={home}>
              {t.toPage(creator.name)}
            </a>
          </div>
        </form>
      </div>
    </section>
  );
}
