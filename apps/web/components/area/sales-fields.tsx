'use client';
import { opensLater } from '@aera/core/page';
import { fromLocal } from '@aera/core/time';
import { useMemo } from 'react';
import { formatPrice, parsePrice } from '@/lib/money';
import { inAWeek, salesFields, type LaterFor, type SalesForm, type Who } from '@/lib/sales';
import { activeRules, readRules, type RuleErrors } from '@/lib/sales-rules';
import type { Price, SalesSettings } from '@/lib/types';
import { useMessages } from '../i18n';
import { useArea } from './area';
import { PriceField } from './offer-editors';
import { monthlyPrice } from './offers';
import { inRange } from './price-range';
import { SalesRulesFields } from './sales-rules-fields';

const VISIBILITY = ['blurred', 'title_only', 'hidden'] as const;
export interface SalesErrors {
  tiers?: string;
  later?: string;
  price?: string;
  suggested?: string;
  members?: string;
  intro?: string;
  first?: string;
  later_price?: string;
  ends?: string;
  quantity?: string;
  free?: string;
}
/** Felder in der Reihenfolge, in der sie stehen: Der Fokus springt auf das erste mit einem Fehler. */
export const SALES_FIELDS: [keyof SalesErrors, string][] = [
  ['tiers', 'post-tier'],
  ['later', 'post-later-day'],
  ['price', 'post-price'],
  ['suggested', 'post-suggested'],
  ['members', 'rule-members'],
  ['intro', 'rule-introPrice'],
  ['first', 'rule-firstCount'],
  ['later_price', 'rule-laterDays'],
  ['quantity', 'rule-quantity'],
  ['ends', 'rule-endsDay'],
  ['free', 'rule-freeDays'],
];
/** Springt zu einem Feld, auch wenn es zugeklappt ist. */
export function focusField(id: string) {
  const field = document.getElementById(id);
  const closed = field?.closest('details');
  if (closed) closed.open = true;
  field?.focus();
}

export type PriceForm = Pick<SalesForm, 'free' | 'price' | 'suggested'>;

/** Preis aus den Feldern in der Währung des Creators; leer, solange kein gültiger Betrag dasteht. */
export function useOncePrice({ free, price: text, suggested }: PriceForm) {
  const { area, onboarding } = useMessages();
  const currency = useArea().data.creator.default_currency;
  return useMemo(() => {
    const amount = parsePrice(text);
    const proposal = free ? parsePrice(suggested) : null;
    const price: Price[] = inRange(amount)
      ? [
          {
            currency,
            model: free ? 'pay_what_you_want' : 'fixed',
            amount_minor: amount,
            suggested_minor: proposal,
            billing_interval: 'once',
          },
        ]
      : [];
    return {
      price,
      errors: (needed: boolean): Pick<SalesErrors, 'price' | 'suggested'> => ({
        ...((needed || text.trim()) && !inRange(amount) && { price: onboarding.priceInvalid }),
        ...(free &&
          suggested.trim() &&
          (!inRange(proposal) || proposal < (amount ?? 0)) && { suggested: area.editor.suggestedInvalid }),
      }),
    };
  }, [free, text, suggested, currency, area, onboarding]);
}

/** Was aus den Feldern wird. `priceNeeded`: Ein Entwurf darf noch ohne Preis sein. `published`: Tag des Erscheinens. */
export function useSales(form: SalesForm, published: string | null = null) {
  const { area, rules: ruleTexts } = useMessages();
  const { tiers, user } = useArea().data;
  const once = useOncePrice(form);
  return useMemo(() => {
    const { who, chosen, single } = form;
    const later = who === 'tier' ? form.later : null;
    const at = later?.day && later.time ? fromLocal(later.day, later.time, user.time_zone) : null;
    const next = { available_from: at?.toISOString() };
    const rest = tiers.filter((tier) => !chosen.includes(tier.id));
    const sold = who === 'purchase' || (who === 'tier' && single);
    const { rules, errors: ruleErrors } = readRules(form.rules, ruleTexts, {
      sold,
      fixed: !form.free,
      full: once.price[0]?.amount_minor ?? null,
      zone: user.time_zone,
      tiers: (who === 'tier' ? rest : tiers).map((tier) => tier.id),
      published,
      before: form.known,
      inRange,
    });
    return {
      sold,
      rules,
      closed: who !== 'public',
      access: [
        ...(who === 'tier' ? chosen.map((tier_id) => ({ kind: 'tier', tier_id })) : [{ kind: who }]),
        ...(who === 'tier' && single ? [{ kind: 'purchase' }] : []),
        ...(!later || !at
          ? []
          : later.for === 'tiers'
            ? rest.map((tier) => ({ kind: 'tier', tier_id: tier.id, ...next }))
            : [{ kind: later.for, ...next }]),
      ] as SalesSettings['access'],
      /** In der Währung des Creators; leer, solange kein gültiger Betrag dasteht. */
      price: sold ? once.price : [],
      errors: (priceNeeded: boolean): SalesErrors => ({
        ...(who === 'tier' && !chosen.length && { tiers: area.editor.tierMissing }),
        ...(later && !at && { later: area.editor.timeMissing }),
        ...(at && !opensLater(next) && { later: area.editor.timePast }),
        ...(sold && once.errors(priceNeeded)),
        ...(who !== 'public' && renamed(ruleErrors)),
      }),
    };
  }, [form, once, area, ruleTexts, tiers, user, published]);
}
/** «later» heisst bei den Feldern schon der spätere Zugang. */
const renamed = ({ later, ...rest }: RuleErrors): SalesErrors => ({
  ...rest,
  ...(later && { later_price: later }),
});

/** Festpreis oder freie Preiswahl mit Mindestpreis (E-4), für Beiträge und Produkte. */
export function OncePrice({
  fixed,
  required,
  id,
  value,
  errors,
  onChange,
}: {
  id: string;
  fixed?: boolean;
  required?: boolean;
  value: PriceForm;
  errors: Pick<SalesErrors, 'price' | 'suggested'>;
  onChange: (change: Partial<PriceForm>) => void;
}) {
  const e = useMessages().area.editor;
  const currency = useArea().data.creator.default_currency;
  const { free } = value;
  return (
    <>
      {!fixed && (
        <div className="radios">
          {[false, true].map((model) => (
            <label key={String(model)}>
              <input
                type="radio"
                name="price-model"
                checked={free === model}
                onChange={() => onChange({ free: model })}
              />
              {model ? e.freeChoice : e.fixedPrice}
            </label>
          ))}
        </div>
      )}
      <PriceField
        id={`${id}-price`}
        required={required}
        label={free ? e.minimum : e.amount}
        currency={currency}
        value={value.price}
        error={errors.price}
        onChange={(price) => onChange({ price })}
      />
      {free && (
        <div className="field">
          <label htmlFor={`${id}-suggested`}>{e.suggested}</label>
          <span className="affix">
            <span className="before">{currency}</span>
            <input
              id={`${id}-suggested`}
              inputMode="decimal"
              autoComplete="off"
              value={value.suggested}
              onChange={({ target }) => onChange({ suggested: target.value })}
              aria-invalid={Boolean(errors.suggested)}
              aria-describedby={`${id}-suggested-error`}
            />
          </span>
          <p className="err" id={`${id}-suggested-error`}>
            {errors.suggested}
          </p>
        </div>
      )}
    </>
  );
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
  const { tiers, creator, user } = data;
  const { sold, rules } = useSales(value);
  const { who, chosen, single, later } = value;
  const others = tiers.some((tier) => !chosen.includes(tier.id));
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
                    // Vorlagen kennen kein Datum.
                    later: null,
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
      {who === 'tier' && (
        <label className="check">
          <input
            type="checkbox"
            checked={later !== null}
            onChange={({ target }) => set({ later: target.checked ? inAWeek(user.time_zone) : null })}
          />
          <span>{e.early}</span>
        </label>
      )}
      {who === 'tier' && later && (
        <fieldset>
          <legend>{e.laterFor}</legend>
          <div className="radios">
            {(['public', 'follower', ...(others ? ['tiers'] : [])] as LaterFor[]).map((kind) => (
              <label key={kind}>
                <input
                  type="radio"
                  name="later-for"
                  checked={later.for === kind}
                  onChange={() => set({ later: { ...later, for: kind } })}
                />
                {kind === 'tiers' ? e.otherTiers : e[kind]}
              </label>
            ))}
          </div>
          <div className="moment">
            {(['day', 'time'] as const).map((part) => (
              <div className="field" key={part}>
                <label htmlFor={`post-later-${part}`}>{e[part]}</label>
                <input
                  id={`post-later-${part}`}
                  type={part === 'day' ? 'date' : 'time'}
                  value={later[part]}
                  onChange={({ target }) => set({ later: { ...later, [part]: target.value } })}
                  aria-invalid={Boolean(errors.later)}
                  aria-describedby="post-later-error post-later-zone"
                />
              </div>
            ))}
          </div>
          <p className="err" id="post-later-error">
            {errors.later}
          </p>
          <p className="sub" id="post-later-zone">
            {e.zone(user.time_zone)}
          </p>
        </fieldset>
      )}
      {sold && (
        <fieldset>
          <legend>{e.price}</legend>
          <OncePrice id="post" value={value} errors={errors} onChange={set} />
          {live && <p className="sub">{e.singleNote}</p>}
        </fieldset>
      )}
      {who !== 'public' && (
        <SalesRulesFields
          value={value.rules}
          onChange={(rules) => set({ rules })}
          errors={{ ...errors, later: errors.later_price }}
          sold={sold}
          fixed={!value.free}
          tiers={who === 'tier' ? tiers.filter((tier) => !chosen.includes(tier.id)) : tiers}
          active={activeRules(rules)}
        />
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
