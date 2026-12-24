'use client';
import { RENTAL_HOURS } from '@aera/core/sales-rules';
import { useEffect, useState } from 'react';
import type { RuleErrors, RulesForm } from '@/lib/sales-rules';
import type { Tier } from '@/lib/types';
import { useMessages } from '../i18n';
import { useArea } from './area';

type Text = {
  [K in keyof RulesForm]: RulesForm[K] extends string ? K : never;
}[keyof RulesForm];

/** Regeln, die selten gebraucht werden, zugeklappt unter Zugang und Preis (V-9 bis V-14). */
export function SalesRulesFields({
  value,
  onChange,
  errors,
  sold,
  fixed,
  tiers,
  active,
}: {
  value: RulesForm;
  onChange: (value: RulesForm) => void;
  errors: RuleErrors;
  /** Der Beitrag ist einzeln zu kaufen, und zwar zu einem festen Preis. */
  sold: boolean;
  fixed: boolean;
  /** Stufen, in denen der Beitrag nicht schon enthalten ist. */
  tiers: Tier[];
  active: number;
}) {
  const messages = useMessages();
  const t = messages.rules;
  const { data } = useArea();
  const currency = data.creator.default_currency;
  const hasPass = data.passes.some((pass) => pass.status === 'published');
  const [open, setOpen] = useState(false);
  const wrong = Object.values(errors).some(Boolean);
  useEffect(() => {
    if (wrong) setOpen(true);
  }, [wrong]);
  const set = (change: Partial<RulesForm>) => onChange({ ...value, ...change });

  const input = (
    name: Text,
    label: string,
    error: keyof RuleErrors,
    kind: 'number' | 'price' | 'day' = 'number',
    hint?: string,
  ) => {
    const id = `rule-${name}`;
    const field = (
      <input
        id={id}
        type={kind === 'day' ? 'date' : 'text'}
        inputMode={kind === 'price' ? 'decimal' : kind === 'number' ? 'numeric' : undefined}
        autoComplete="off"
        value={value[name]}
        onChange={({ target }) => set({ [name]: target.value })}
        aria-invalid={Boolean(errors[error])}
        aria-describedby={`${hint ? `${id}-hint ` : ''}rule-${error}-error`}
      />
    );
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        {kind === 'price' ? (
          <span className="affix">
            <span className="before">{currency}</span>
            {field}
          </span>
        ) : (
          field
        )}
        {hint && <small id={`${id}-hint`}>{hint}</small>}
      </div>
    );
  };
  const problem = (key: keyof RuleErrors) => (
    <p className="err" id={`rule-${key}-error`}>
      {errors[key]}
    </p>
  );
  const check = (name: 'giftable' | 'discounts' | 'buyersOnly' | 'inPass', label: string, hint?: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={value[name]}
        onChange={({ target }) => set({ [name]: target.checked })}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );

  return (
    <details className="more-rules" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        {t.more} <small>{t.active(active)}</small>
      </summary>
      <div className="stack">
        <p className="sub">{t.intro}</p>
        {sold && (
          <fieldset>
            <legend>{t.rental}</legend>
            <div className="radios">
              {([null, ...RENTAL_HOURS] as const).map((hours) => (
                <label key={String(hours)}>
                  <input
                    type="radio"
                    name="rental"
                    checked={value.rental === hours}
                    onChange={() => set({ rental: hours })}
                  />
                  {hours ? t.hours[hours] : t.forever}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {sold && fixed && tiers.length > 0 && (
          <fieldset aria-describedby="rule-members-hint rule-members-error">
            <legend>{t.members}</legend>
            {tiers.map((tier, i) => (
              <div className="field percent" key={tier.id}>
                <label htmlFor={i ? `rule-member-${tier.id}` : 'rule-members'}>{tier.name}</label>
                <input
                  id={i ? `rule-member-${tier.id}` : 'rule-members'}
                  inputMode="numeric"
                  autoComplete="off"
                  value={value.members[tier.id] ?? ''}
                  onChange={({ target }) =>
                    set({ members: { ...value.members, [tier.id]: target.value.replace(/%/g, '') } })
                  }
                  aria-invalid={Boolean(errors.members)}
                />
              </div>
            ))}
            <small id="rule-members-hint">{t.membersHint}</small>
            {problem('members')}
          </fieldset>
        )}
        {sold && fixed && (
          <>
            <fieldset>
              <legend>{t.introPrice}</legend>
              <div className="moment">
                {input('introPrice', t.introAmount, 'intro', 'price')}
                {input('introDay', t.until, 'intro', 'day')}
              </div>
              {problem('intro')}
            </fieldset>
            <fieldset>
              <legend>{t.first}</legend>
              <div className="moment">
                {input('firstCount', t.firstCount, 'first')}
                {input('firstPrice', t.firstAmount, 'first', 'price')}
              </div>
              {problem('first')}
            </fieldset>
            <fieldset>
              <legend>{t.later}</legend>
              <div className="moment">
                {input('laterDays', t.laterDays, 'later')}
                {input('laterPrice', t.laterAmount, 'later', 'price')}
              </div>
              <small>{t.laterHint}</small>
              {problem('later')}
            </fieldset>
          </>
        )}
        {sold && (
          <>
            {input('quantity', t.quantity, 'quantity', 'number', t.quantityHint)}
            {problem('quantity')}
            {input('endsDay', t.ends, 'ends', 'day', t.endsHint)}
            {problem('ends')}
          </>
        )}
        {input('freeDays', t.free, 'free', 'number', t.freeHint)}
        {problem('free')}
        {sold && check('giftable', t.giftable)}
        {sold && check('discounts', t.discounts)}
        {(hasPass || !value.inPass) && check('inPass', messages.packs.inPass)}
        {check('buyersOnly', t.buyersOnly, t.buyersOnlyHint)}
      </div>
    </details>
  );
}
