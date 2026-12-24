'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { accentColors } from '@/lib/color';
import type { Checkout, CheckoutStatus, PublicPage } from '@/lib/types';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import type { BuyItem } from './context';
import { Details } from './details';
import { Payment } from './payment';
import { Result } from './result';

export interface Shop {
  creator: Pick<PublicPage['creator'], 'id' | 'handle' | 'name'>;
  stripeKey: string;
  origin: string;
  /** Farbe des Creators; ohne sie gilt die von Ovateo. */
  color?: string;
}

/** Drei Schritte: Angaben, Zahlung, Bestätigung (F-2). */
export function CheckoutDialog({
  start,
  onClose,
  ...shop
}: Shop & {
  start: { item: BuyItem } | { returned: string };
  /** Mit der Art des Kaufs, falls einer zustande kam. */
  onClose: (bought: CheckoutStatus['kind'] | null) => void;
}) {
  const t = useMessages().checkout;
  const [item, returned] = 'item' in start ? [start.item, null] : [null, start.returned];
  const [step, setStep] = useState<
    | { name: 'details' }
    | { name: 'payment'; checkout: Checkout & { client_secret: string } }
    | { name: 'done'; token: string }
  >(returned ? { name: 'done', token: returned } : { name: 'details' });
  const [label, setLabel] = useState(
    item?.kind === 'tip' ? t.tipTitle(shop.creator.name) : shop.creator.name,
  );
  const [bought, setBought] = useState<CheckoutStatus['kind'] | null>(null);
  /** Während Stripe arbeitet, soll sich die Kasse nicht schliessen. */
  const busy = useRef(false);
  const head = useRef<HTMLParagraphElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else head.current?.focus();
  }, [step.name]);

  const number = { details: 1, payment: 2, done: 3 }[step.name];
  const close = () => {
    if (!busy.current) onClose(bought);
  };
  return (
    <Dialog title={label} onClose={close} style={shop.color ? accentColors(shop.color) : undefined}>
      <p className="sub" ref={head} tabIndex={-1}>
        {t.step(number, t.steps[step.name])}
      </p>
      {step.name === 'details' && item && (
        <Details
          shop={shop}
          item={item}
          onLabel={(name) => item.kind !== 'tip' && setLabel(name)}
          onClose={close}
          onStart={(checkout) => {
            const { client_secret, checkout_token } = checkout;
            setStep(
              client_secret
                ? { name: 'payment', checkout: { ...checkout, client_secret } }
                : { name: 'done', token: checkout_token },
            );
          }}
        />
      )}
      {step.name === 'payment' && (
        <Payment
          stripeKey={shop.stripeKey}
          checkout={step.checkout}
          busy={busy}
          onBack={() => setStep({ name: 'details' })}
          onPaid={() => setStep({ name: 'done', token: step.checkout.checkout_token })}
        />
      )}
      {step.name === 'done' && (
        <Result
          token={step.token}
          origin={shop.origin}
          returned={returned !== null}
          onBought={setBought}
          onAgain={item ? () => setStep({ name: 'details' }) : null}
          onClose={close}
        />
      )}
    </Dialog>
  );
}

export const codeOf = (err: unknown) => (err instanceof ApiError ? err.code : 'internal_error');
