'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { CheckoutStatus } from '@/lib/types';
import { giftPath } from '@aera/core/gifts';
import { CopyLink } from './copy-link';
import { Icon } from '../icons';
import { useMessages } from '../i18n';

const EVERY_MS = 1000;
/** Danach übernimmt die E-Mail. */
const GIVE_UP_MS = 60_000;

/** Dritter Schritt: wartet auf die Bestätigung von Stripe und zeigt, wie es weitergeht. */
export function Result({
  token,
  origin,
  returned,
  onBought,
  onAgain,
  onClose,
}: {
  token: string;
  /** Hauptdomain; dort liegen Geschenke. */
  origin: string;
  returned: boolean;
  onBought: (kind: CheckoutStatus['kind']) => void;
  onAgain: (() => void) | null;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.checkout;
  const [state, setState] = useState<CheckoutStatus | 'slow' | null>(null);
  const bought = useRef(onBought);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    const until = Date.now() + GIVE_UP_MS;
    async function ask() {
      // Eine verlorene Anfrage ist kein Ergebnis; die nächste fragt nochmals.
      const status = await api<CheckoutStatus>(
        'GET',
        `/checkout/${encodeURIComponent(token)}${returned ? '?returned=true' : ''}`,
      ).catch(() => null);
      if (!current) return;
      if (status && status.status !== 'processing') {
        if (status.shipping && status.status === 'paid') window.dispatchEvent(new Event('ovateo-paid'));
        setState(status);
        if (status.has_access) bought.current(status.kind);
      } else if (Date.now() > until) setState('slow');
      else timer = setTimeout(ask, EVERY_MS);
    }
    void ask();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [token, returned]);

  const close = (label: string, primary = true) => (
    <button type="button" className={primary ? 'btn primary' : 'btn'} onClick={onClose}>
      {label}
    </button>
  );
  if (state === null) {
    return (
      <p aria-live="polite" className="waiting">
        {t.confirming}
      </p>
    );
  }
  if (state === 'slow') {
    return (
      <>
        <p role="status">{t.slow}</p>
        <div className="actions">{close(t.close)}</div>
      </>
    );
  }
  if (state.status !== 'paid') {
    return (
      <>
        <div role="alert">
          <h3>{t.failed}</h3>
          <p>{t.failedText}</p>
        </div>
        <div className="actions">
          {close(t.close, !onAgain)}
          {onAgain && (
            <button type="button" className="btn primary" onClick={onAgain}>
              {t.again}
            </button>
          )}
        </div>
      </>
    );
  }
  const { kind, gift_code } = state;
  const link = gift_code && new URL(giftPath(gift_code), origin).href;
  return (
    <>
      <div role="status" className="bought">
        <Icon name="ok" size={28} />
        <h3>{state.shipping ? messages.studio.orders : t.done[kind]}</h3>
        <p>
          {state.shipping ? (
            <>
              <a href={origin + '/bestellungen'}>{messages.studio.orders} ↗</a> · {t.mailed}
            </>
          ) : state.access_by_email && kind !== 'tip' && kind !== 'wish' ? (
            t.byEmail
          ) : (
            `${t.doneText[kind]} ${t.mailed}`
          )}
        </p>
      </div>
      {link && (
        <CopyLink
          label={messages.gifts.link}
          copy={messages.gifts.copy}
          copied={messages.gifts.copied}
          url={link}
        />
      )}
      <div className="actions">{close(kind === 'post' && state.has_access ? t.view : t.close)}</div>
    </>
  );
}
