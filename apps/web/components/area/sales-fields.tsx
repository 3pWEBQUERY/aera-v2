'use client';
import { useMemo } from 'react';
import { formatPrice, parsePrice } from '@/lib/money';
import { salesFields, type SalesForm, type Who } from '@/lib/sales';
import type { Price } from '@/lib/types';
import { useMessages } from '../i18n';
import { useArea } from './area';
import { inRange, PriceField } from './offer-editors';
import { monthlyPrice } from './offers';

const VISIBILITY = ['blurred', 'title_only', 'hidden'] as const;
export interface SalesErrors {
  tiers?: string;
  price?: string;
  suggested?: string;
}
/** Felder in der Reihenfolge, in der sie stehen: Der Fokus springt auf das erste mit einem Fehler. */
export const SALES_FIELDS: [keyof SalesErrors, string][] = [
  ['tiers', 'post-tier'],
  ['price', 'post-price'],
  ['suggested', 'post-suggested'],
];

/** Was aus den Feldern wird. `priceNeeded`: Ein Entwurf darf noch ohne Preis sein. */
export function useSales(form: SalesForm) {
  const { area, onboarding } = useMessages();
  const { data } = useArea();
  return useMemo(() => {
    const { who, chosen, single, free } = form;
    const sold = who === 'purchase' || (who === 'tier' && single);
    const amount = parsePrice(form.price);
    const proposal = free ? parsePrice(form.suggested) : null;
    const price: Price[] =
      sold && inRange(amount)
        ? [
            {
              currency: data.creator.default_currency,
              model: free ? 'pay_what_you_want' : 'fixed',
              amount_minor: amount,
              suggested_minor: proposal,
              billing_interval: 'once',
            },
          ]
        : [];
    return {
      sold,
      closed: who !== 'public',
      access: [
        ...(who === 'tier' ? chosen.map((tier_id) => ({ kind: 'tier', tier_id })) : [{ kind: who }]),
        ...(who === 'tier' && single ? [{ kind: 'purchase' }] : []),
      ],
      /** In der Währung des Creators; leer, solange kein gültiger Betrag dasteht. */
      price,
      errors: (priceNeeded: boolean): SalesErrors => ({
        ...(who === 'tier' && !chosen.length && { tiers: area.editor.tierMissing }),
        ...(sold &&
          (priceNeeded || form.price.trim()) &&
          !inRange(amount) && { price: onboarding.priceInvalid }),
        ...(sold &&
          free &&
          form.suggested.trim() &&
          (!inRange(proposal) || proposal < (amount ?? 0)) && { suggested: area.editor.suggestedInvalid }),
      }),
    };
  }, [form, data.creator.default_currency, area, onboarding]);
}

interface Props {
  value: SalesForm;
  onChange: (value: SalesForm) => void;
}

/** Wer den Beitrag sieht und was er kostet, auf Wunsch aus einer Vorlage (V-1 bis V-6). */
export function SalesFields({
  value,
  onChange,
  errors,
  live,
  onTemplate,
}: Props & {
  errors: SalesErrors;
  /** Einer der Beiträge ist schon erschienen und vielleicht verkauft. */
  live: boolean;
  onTemplate?: (value: SalesForm, setsVisibility: boolean) => void;
}) {
  const t = useMessages().area;
  const e = t.editor;
  const { data, say } = useArea();
  const { tiers, creator } = data;
  const { sold } = useSales(value);
  const { who, chosen, single, free } = value;
  const set = (change: Partial<SalesForm>) => onChange({ ...value, ...change });
  return (
    <>
      {data.templates.length > 0 && (
        <fieldset>
          <legend>{t.template.apply}</legend>
          <div className="choices">
            {data.templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => {
                  const next = {
                    ...salesFields(
                      template,
                      tiers.map((tier) => tier.id),
                      creator.default_currency,
                    ),
                    visibility: template.locked_visibility ?? value.visibility,
                  };
                  if (onTemplate) onTemplate(next, template.locked_visibility !== null);
                  else onChange(next);
                  say(t.template.applied(template.name));
                }}
              >
                {template.name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend>{e.who}</legend>
        <div className="radios">
          {(['public', 'follower', ...(tiers.length ? (['tier'] as const) : []), 'purchase'] as Who[]).map(
            (kind) => (
              <label key={kind}>
                <input type="radio" name="who" checked={who === kind} onChange={() => set({ who: kind })} />
                {e[kind]}
              </label>
            ),
          )}
        </div>
      </fieldset>
      {who === 'tier' && (
        <fieldset aria-describedby="post-tier-error">
          <legend>{e.tierWhich}</legend>
          {tiers.map((tier, i) => {
            const price = monthlyPrice(tier, creator.default_currency);
            return (
              <label className="check" key={tier.id}>
                <input
                  id={i ? undefined : 'post-tier'}
                  type="checkbox"
                  checked={chosen.includes(tier.id)}
                  onChange={({ target }) =>
                    set({
                      chosen: target.checked ? [...chosen, tier.id] : chosen.filter((x) => x !== tier.id),
                    })
                  }
                />
                <span>
                  {tier.name}{' '}
                  {price && <span className="sub">{formatPrice(price.amount_minor, price.currency)}</span>}
                </span>
              </label>
            );
          })}
          <p className="err" id="post-tier-error">
            {errors.tiers}
          </p>
        </fieldset>
      )}
      {who === 'tier' && (
        <label className="check">
          <input
            type="checkbox"
            checked={single}
            onChange={({ target }) => set({ single: target.checked })}
          />
          <span>{e.alsoSingle}</span>
        </label>
      )}
      {sold && (
        <fieldset>
          <legend>{e.price}</legend>
          <div className="radios">
            {[false, true].map((model) => (
              <label key={String(model)}>
                <input
                  type="radio"
                  name="price-model"
                  checked={free === model}
                  onChange={() => set({ free: model })}
                />
                {model ? e.freeChoice : e.fixedPrice}
              </label>
            ))}
          </div>
          <PriceField
            id="post-price"
            label={free ? e.minimum : e.amount}
            currency={creator.default_currency}
            value={value.price}
            error={errors.price}
            onChange={(price) => set({ price })}
          />
          {free && (
            <div className="field">
              <label htmlFor="post-suggested">{e.suggested}</label>
              <span className="affix">
                <span className="before">{creator.default_currency}</span>
                <input
                  id="post-suggested"
                  inputMode="decimal"
                  autoComplete="off"
                  value={value.suggested}
                  onChange={({ target }) => set({ suggested: target.value })}
                  aria-invalid={Boolean(errors.suggested)}
                  aria-describedby="post-suggested-error"
                />
              </span>
              <p className="err" id="post-suggested-error">
                {errors.suggested}
              </p>
            </div>
          )}
          {live && <p className="sub">{e.singleNote}</p>}
        </fieldset>
      )}
      {(who === 'tier' || who === 'purchase') && !data.state.paid_offers_visible && (
        <p className="sub">{e.payoutFirst}</p>
      )}
    </>
  );
}

/** Was alle anderen von einem geschlossenen Beitrag sehen (M-8). */
export function VisibilityField({ value, onChange }: Props) {
  const e = useMessages().area.editor;
  return (
    <div className="radios">
      {VISIBILITY.map((visibility) => (
        <label key={visibility}>
          <input
            type="radio"
            name="visibility"
            checked={value.visibility === visibility}
            onChange={() => onChange({ ...value, visibility })}
          />
          {e.visibility[visibility]}
        </label>
      ))}
    </div>
  );
}
