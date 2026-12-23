'use client';
import { CURRENCIES } from '@aera/core/onboarding';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import { dayName } from '@/lib/post-time';
import type { Price } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useArea } from './area';
import { inRange } from './price-range';

interface Amounts {
  price: string;
  suggested: string;
}
/** Eingaben je Währung ausser der des Creators. Leer heisst: in dieser Währung nicht zu kaufen. */
export type OtherPriceForm = Record<string, Amounts>;

export const otherPriceForm = (prices: Price[], main: string): OtherPriceForm =>
  Object.fromEntries(
    CURRENCIES.filter((currency) => currency !== main).map((currency) => {
      const price = prices.find((p) => p.currency === currency);
      return [
        currency,
        {
          price: price ? priceText(price.amount_minor) : '',
          suggested: price?.suggested_minor ? priceText(price.suggested_minor) : '',
        },
      ];
    }),
  );

const fieldId = (key: keyof Amounts, currency: string) => `other-${key}-${currency}`;

/** Preise aus den Feldern und die ungültigen Felder. `free`: Der Fan wählt den Betrag ab dem Mindestpreis (E-4). */
export function readOtherPrices(form: OtherPriceForm, free = false) {
  const prices: { currency: string; amount_minor: number; suggested_minor: number | null }[] = [];
  const wrong: string[] = [];
  for (const [currency, amounts] of Object.entries(form)) {
    const amount = parsePrice(amounts.price);
    const proposal = parsePrice(amounts.suggested);
    const hasProposal = free && Boolean(amounts.suggested.trim());
    if (inRange(amount))
      prices.push({ currency, amount_minor: amount, suggested_minor: hasProposal ? proposal : null });
    else if (amounts.price.trim() || hasProposal) wrong.push(fieldId('price', currency));
    if (hasProposal && (!inRange(proposal) || proposal < (amount ?? 0)))
      wrong.push(fieldId('suggested', currency));
  }
  return { prices, wrong };
}

/** Preise in den übrigen Währungen, auf Wunsch zum Tageskurs umgerechnet (E-7). */
export function OtherPrices({
  value,
  main,
  free = false,
  wrong,
  onChange,
}: {
  value: OtherPriceForm;
  /** Was in der Währung des Creators dasteht. */
  main: Amounts;
  free?: boolean;
  wrong: string[];
  onChange: (value: OtherPriceForm) => void;
}) {
  const e = useMessages().area.editor;
  const locale = useLocale();
  const currency = useArea().data.creator.default_currency;
  const { run, pending, error } = useAction();
  const [day, setDay] = useState('');
  const amount = parsePrice(main.price);
  const proposal = free ? parsePrice(main.suggested) : null;

  const convert = () =>
    run('convert', async () => {
      const ask = (amount_minor: number) =>
        api<{ suggestions: { currency: string; amount_minor: number }[]; rate_date: string }>(
          'POST',
          '/price-suggestions',
          { amount: { amount_minor, currency } },
        );
      const [prices, proposals] = await Promise.all([
        ask(amount!),
        inRange(proposal) ? ask(proposal) : undefined,
      ]);
      const text = (from: typeof prices | undefined, wanted: string) => {
        const found = from?.suggestions.find((s) => s.currency === wanted);
        return found ? priceText(found.amount_minor) : '';
      };
      onChange(
        Object.fromEntries(
          Object.keys(value).map((other) => [
            other,
            { price: text(prices, other), suggested: text(proposals, other) },
          ]),
        ),
      );
      setDay(prices.rate_date);
    });

  return (
    <fieldset className="other-prices" aria-describedby="other-prices-hint">
      <legend>{e.otherPrices}</legend>
      <p className="sub" id="other-prices-hint">
        {e.otherPricesHint}
      </p>
      {(['price', ...(free ? (['suggested'] as const) : [])] as const).map((key) => (
        <div className="pair" key={key}>
          {Object.entries(value).map(([other, amounts]) => {
            const id = fieldId(key, other);
            const invalid = wrong.includes(id);
            return (
              <div className="field" key={other}>
                <label htmlFor={id}>
                  {key === 'suggested' ? e.suggestedIn(other) : free ? e.minimumIn(other) : e.priceIn(other)}
                </label>
                <span className="affix">
                  <span className="before">{other}</span>
                  <input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={amounts[key]}
                    onChange={({ target }) =>
                      onChange({ ...value, [other]: { ...amounts, [key]: target.value } })
                    }
                    aria-invalid={invalid}
                    aria-describedby={`${id}-error`}
                  />
                </span>
                <p className="err" id={`${id}-error`}>
                  {invalid && (key === 'price' ? e.otherInvalid : e.suggestedInvalid)}
                </p>
              </div>
            );
          })}
        </div>
      ))}
      <button
        type="button"
        className="btn small self-start"
        aria-disabled={!inRange(amount) || pending !== null}
        onClick={() => inRange(amount) && void convert()}
      >
        {inRange(amount) ? e.convert(formatPrice(amount, currency)) : e.convertEmpty(currency)}
      </button>
      <p role="status" className={error ? 'err' : 'sub'}>
        {error || (day && e.converted(dayName(day, locale)))}
      </p>
    </fieldset>
  );
}
