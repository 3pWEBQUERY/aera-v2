'use client';
import { loadStripe } from '@stripe/stripe-js/pure';
import type { StripeCheckoutLoadActionsSuccess } from '@stripe/stripe-js';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { formatPrice } from '@/lib/money';
import type { Checkout } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { appearance } from './appearance';

/** Zweiter Schritt: Karte, Apple Pay, Google Pay, TWINT oder Lastschrift, alles bei Stripe eingegeben. */
export function Payment({
  stripeKey,
  checkout,
  busy,
  onBack,
  onPaid,
}: {
  stripeKey: string;
  checkout: Pick<Checkout, 'total'> & { client_secret: string };
  busy: RefObject<boolean>;
  onBack: () => void;
  onPaid: () => void;
}) {
  const { checkout: t, trial } = useMessages();
  const locale = useLocale();
  const mount = useRef<HTMLDivElement>(null);
  const [actions, setActions] = useState<StripeCheckoutLoadActionsSuccess | null>(null);
  const [ready, setReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const { client_secret, total } = checkout;

  useEffect(() => {
    let current = true;
    const place = mount.current!;
    let remove = () => {};
    async function load() {
      const stripe = await loadStripe(stripeKey, { locale });
      if (!stripe || !current) return;
      const sdk = stripe.initCheckoutElementsSdk({
        clientSecret: client_secret,
        elementsOptions: { appearance: appearance(place) },
      });
      sdk.on('change', (session) => current && setReady(session.canConfirm));
      const loaded = await sdk.loadActions();
      if (!current) return;
      if (loaded.type === 'error') throw new Error(loaded.error.message);
      const element = sdk.createPaymentElement({ layout: 'accordion' });
      element.mount(place);
      remove = () => element.destroy();
      setActions(loaded.actions);
    }
    load().catch((err: unknown) => {
      console.error(err);
      if (current) setError(t.paymentFailed);
    });
    return () => {
      current = false;
      remove();
    };
  }, [stripeKey, client_secret, locale, t]);

  async function pay() {
    if (!actions || paying) return;
    setPaying(true);
    setError('');
    busy.current = true;
    try {
      // TWINT und manche Banken leiten weiter; dann geht es mit der Rückkehr auf die Seite weiter.
      const result = await actions.confirm({ redirect: 'if_required' });
      busy.current = false;
      if (result.type === 'success') return onPaid();
      setError(result.error.message);
    } catch (err) {
      console.error(err);
      setError(t.paymentFailed);
    }
    busy.current = false;
    setPaying(false);
  }

  return (
    <>
      <div className="pay" ref={mount} />
      {!actions && !error && <p aria-live="polite">{t.loading}</p>}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" aria-disabled={paying} onClick={() => !paying && onBack()}>
          {t.back}
        </button>
        <button
          type="button"
          className="btn primary"
          aria-disabled={!ready || paying}
          onClick={() => ready && void pay()}
        >
          {paying
            ? t.paying
            : total.amount_minor
              ? t.pay(formatPrice(total.amount_minor, total.currency))
              : trial.start}
        </button>
      </div>
    </>
  );
}
