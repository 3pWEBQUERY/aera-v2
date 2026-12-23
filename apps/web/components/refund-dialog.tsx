'use client';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { useAction } from './use-action';

const REASONS = ['requested', 'withdrawal', 'duplicate', 'fraud', 'moderation'] as const;

/** Erstattet eine Zahlung ganz oder teilweise. Der Betrag steht auf der Schaltfläche, darum fragt sie nicht nochmals. */
export function RefundDialog({
  path,
  text,
  currency,
  rest,
  onDone,
  onBack,
  onClose,
}: {
  /** Route, die erstattet. */
  path: string;
  text: string;
  currency: string;
  /** Was höchstens zurückgeht. */
  rest: number;
  onDone: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const { area, payments: t } = useMessages();
  const { run, pending, error } = useAction();
  const [amount, setAmount] = useState(priceText(rest));
  const [reason, setReason] = useState<(typeof REASONS)[number]>('requested');
  // Bleibt bei einer Anfrage ohne Antwort gleich, damit ein zweiter Versuch nicht doppelt erstattet.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const minor = parsePrice(amount);
  const valid = minor !== null && minor > 0 && minor <= rest;
  const most = formatPrice(rest, currency);
  const renew = () => setKey(crypto.randomUUID());
  return (
    <Dialog title={t.refundTitle} onClose={onClose}>
      <p>{text}</p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          void run('refund', async () => {
            try {
              await api('POST', path, { reason, amount_minor: minor }, { 'idempotency-key': key });
            } catch (err) {
              if (err instanceof ApiError && err.code !== 'offline') renew();
              throw err;
            }
            onDone();
          });
        }}
      >
        <div className="field">
          <label htmlFor="refund-amount">{t.refundAmount}</label>
          <span className="affix">
            <span className="before">{currency}</span>
            <input
              id="refund-amount"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={({ target }) => {
                setAmount(target.value);
                renew();
              }}
              aria-invalid={!valid}
              aria-describedby="refund-hint"
            />
          </span>
          <p className={valid ? 'sub' : 'err'} id="refund-hint">
            {valid ? t.refundAll(most) : t.refundInvalid(most)}
          </p>
        </div>
        <div className="field">
          <label htmlFor="refund-reason">{t.refundReason}</label>
          <select
            id="refund-reason"
            value={reason}
            onChange={({ target }) => {
              setReason(target.value as typeof reason);
              renew();
            }}
          >
            {REASONS.map((key) => (
              <option key={key} value={key}>
                {t.refundReasons[key]}
              </option>
            ))}
          </select>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onBack}>
            {area.cancel}
          </button>
          <button type="submit" className="btn danger" aria-disabled={!valid || pending !== null}>
            {valid ? t.refundDo(formatPrice(minor, currency)) : t.refund}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
