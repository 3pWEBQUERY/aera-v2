'use client';
import { PASS_HOURS, type PassHours } from '@aera/core/passes';
import { useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { Pass } from '@/lib/types';
import { useArea } from '../area/area';
import { PriceField } from '../area/offer-editors';
import { inRange } from '../area/price-range';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';

const fieldId = (hours: PassHours) => `pass-${hours}`;

/** Zeitpässe ein- und ausschalten, je Dauer mit einem Preis (E-8). */
export function Passes() {
  const t = useMessages().packs;
  const messages = useMessages();
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const currency = data.creator.default_currency;
  const amountOf = (pass?: Pass) => pass?.prices.find((p) => p.currency === currency)?.amount_minor ?? null;
  const saved = (hours: PassHours) => data.passes.find((pass) => pass.hours === hours);
  const [form, setForm] = useState(() =>
    PASS_HOURS.map((hours) => {
      const amount = amountOf(saved(hours));
      return { hours, on: saved(hours)?.status === 'published', price: amount ? priceText(amount) : '' };
    }),
  );
  const [wrong, setWrong] = useState<PassHours[]>([]);
  const change = (hours: PassHours, part: { on?: boolean; price?: string }) => {
    setForm(form.map((row) => (row.hours === hours ? { ...row, ...part } : row)));
    setWrong(wrong.filter((x) => x !== hours));
  };
  function submit() {
    const missing = form.filter((row) => row.on && !inRange(parsePrice(row.price))).map((row) => row.hours);
    setWrong(missing);
    if (missing[0]) return document.getElementById(fieldId(missing[0]))?.focus();
    void run('save', async () => {
      for (const { hours, on, price } of form) {
        // Was nie eingeschaltet war, braucht es auch nicht.
        if (!on && !saved(hours)) continue;
        const amount_minor = parsePrice(price);
        await api('PUT', `/passes/${hours}`, {
          status: on ? 'published' : 'draft',
          prices: inRange(amount_minor)
            ? [{ currency, model: 'fixed', amount_minor, billing_interval: 'once' }]
            : [],
        });
      }
      say(t.passSaved);
      refresh();
    });
  }
  return (
    <section className="panel" aria-labelledby="passes">
      <header>
        <h2 id="passes">{t.passes}</h2>
        <p className="sub">{t.passesText}</p>
      </header>
      <form
        className="inner stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {form.map(({ hours, on, price }) => (
          <div className="stack" key={hours}>
            <label className="check">
              <input
                type="checkbox"
                checked={on}
                onChange={({ target }) => change(hours, { on: target.checked })}
              />
              <span>{t.offer(t.times[hours])}</span>
            </label>
            {on && (
              <PriceField
                id={fieldId(hours)}
                label={t.priceFor(t.times[hours])}
                currency={currency}
                value={price}
                error={wrong.includes(hours) ? t.amountMissing : undefined}
                onChange={(price) => change(hours, { price })}
              />
            )}
          </div>
        ))}
        {!data.state.paid_offers_visible && <p className="sub">{t.payoutFirst}</p>}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="btn" aria-disabled={pending !== null}>
            {messages.area.save}
          </button>
        </div>
      </form>
    </section>
  );
}
