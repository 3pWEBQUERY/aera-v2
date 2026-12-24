'use client';
import { PROMO_CODE_MAX } from '@aera/core/promo';
import { useId, useState } from 'react';
import { formatPrice } from '@/lib/money';
import type { CheckoutQuote } from '@/lib/types';
import { useMessages } from '../i18n';

/** Rabattcode in der Kasse (E-10): eingeben, einlösen, entfernen. */
export function PromoField({
  quote,
  interval,
  draft,
  asked,
  reason,
  onDraft,
  onApply,
}: {
  quote: CheckoutQuote;
  interval: 'month' | 'year' | null;
  draft: string;
  /** Code, nach dem die Kasse gefragt hat. */
  asked: string;
  /** Warum der letzte Code nicht gilt. */
  reason: string;
  onDraft: (code: string) => void;
  onApply: (code: string) => void;
}) {
  const t = useMessages().promoField;
  const id = useId();
  const [open, setOpen] = useState(false);
  const { promo_code: code, discount, discount_months: months } = quote;
  if (code && discount) {
    const amount = formatPrice(discount.amount_minor, discount.currency);
    return (
      <div className="promo-line">
        <p className="ok-line" role="status">
          {months ? t.months(code, amount, months) : interval ? t.year(code, amount) : t.once(code, amount)}
        </p>
        <button type="button" className="btn small quiet" onClick={() => onApply('')}>
          {t.remove(code)}
        </button>
      </div>
    );
  }
  if (asked && discount) return <p className="sub">{quote.sale ? t.betterSale : t.better}</p>;
  if (!open && !reason && !draft) {
    return (
      <button type="button" className="btn quiet start promo-open" onClick={() => setOpen(true)}>
        {t.open}
      </button>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{t.label}</label>
      <div className="promo-row">
        <input
          id={id}
          value={draft}
          maxLength={PROMO_CODE_MAX * 2}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus={open}
          aria-invalid={Boolean(reason) || undefined}
          aria-describedby={`${id}-reason`}
          onChange={({ target }) => onDraft(target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            onApply(draft);
          }}
        />
        <button type="button" className="btn" onClick={() => onApply(draft)}>
          {t.apply}
        </button>
      </div>
      <p className="err" id={`${id}-reason`} role="alert">
        {reason && ((t.reasons as Record<string, string>)[reason] ?? t.reasons.invalid)}
      </p>
    </div>
  );
}
