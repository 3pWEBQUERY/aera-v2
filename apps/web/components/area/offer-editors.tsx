'use client';
import { afterFee, FEES } from '@aera/core/fees';
import { NAME_MAX, PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { BENEFIT_MAX, BENEFITS_MAX, PRODUCT_TEXT_MAX } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { Price } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useArea } from './area';
import { monthlyPrice } from './offers';
import { Confirm, Sheet } from './sheet';

type Errors = { name?: string; price?: string; benefits?: string };
const FIELDS = { name: 'offer-name', price: 'offer-price', benefits: 'benefit-0' };

/** Zeigt die Fehler und stellt den Fokus auf das erste betroffene Feld. */
function firstError(errors: Errors) {
  const key = (['name', 'price', 'benefits'] as const).find((k) => errors[k]);
  if (key) document.getElementById(FIELDS[key])?.focus();
  return Boolean(key);
}
const priceInput = ({
  currency,
  amount_minor,
  billing_interval,
}: Omit<Price, 'model' | 'suggested_minor'>) => ({
  currency,
  model: 'fixed',
  amount_minor,
  billing_interval,
});
export const inRange = (minor: number | null): minor is number =>
  minor !== null && minor >= PRICE_MIN && minor <= PRICE_MAX;

function NameField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={FIELDS.name}>{label}</label>
      <input
        id={FIELDS.name}
        maxLength={NAME_MAX}
        autoComplete="off"
        value={value}
        onChange={({ target }) => onChange(target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby="offer-name-error"
      />
      <p className="err" id="offer-name-error">
        {error}
      </p>
    </div>
  );
}

/** Preis mit dem Betrag, der nach der Gebühr bleibt. */
export function PriceField({
  id = FIELDS.price,
  label,
  currency,
  value,
  error,
  onChange,
}: {
  id?: string;
  label: string;
  currency: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useMessages().onboarding;
  const amount = parsePrice(value);
  return (
    <>
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <span className="affix">
          <span className="before">{currency}</span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={({ target }) => onChange(target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-error`}
          />
        </span>
        <p className="err" id={`${id}-error`}>
          {error}
        </p>
      </div>
      <div className="note between">
        {amount ? (
          <>
            <span>
              {t.net}
              <small>{t.netHint}</small>
            </span>
            <strong>{formatPrice(afterFee(amount, FEES.standardBps), currency)}</strong>
          </>
        ) : (
          <span>{t.netEmpty}</span>
        )}
      </div>
    </>
  );
}

export function TierEditor({ id }: { id?: string }) {
  const messages = useMessages();
  const t = messages.area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const currency = data.creator.default_currency;
  const tier = data.tiers.find((x) => x.id === id);
  const current = tier && monthlyPrice(tier, currency);
  const live = tier?.status === 'published';

  const [name, setName] = useState(tier?.name ?? '');
  const [price, setPrice] = useState(current ? priceText(current.amount_minor) : '');
  const [benefits, setBenefits] = useState(tier?.benefits.length ? tier.benefits : ['']);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
    };

  function submit(finish: boolean) {
    const amount = parsePrice(price);
    const list = benefits.map((b) => b.trim()).filter(Boolean);
    const next: Errors = {
      ...(!name.trim() && { name: messages.onboarding.tierNameMissing }),
      ...((finish || price.trim()) && !inRange(amount) && { price: messages.onboarding.priceInvalid }),
      ...(finish && !list.length && { benefits: e.benefitMissing }),
    };
    setErrors(next);
    if (firstError(next)) return;
    void run('save', async () => {
      const others = (tier?.prices ?? []).filter((p) => p !== current && p.model === 'fixed');
      const body = {
        name: name.trim(),
        benefits: list,
        status: finish ? 'published' : 'draft',
        prices: [
          ...others.map(priceInput),
          ...(inRange(amount)
            ? [priceInput({ currency, amount_minor: amount, billing_interval: 'month' })]
            : []),
        ],
      };
      await (tier ? api('PATCH', `/tiers/${tier.id}`, body) : api('POST', '/tiers', body));
      close();
      refresh();
      say(live ? e.saved : finish ? e.tierReady : e.draftSaved);
    });
  }

  return (
    <Sheet
      title={tier ? e.tierTitle : e.newTier}
      dirty={dirty}
      onSubmit={() => submit(true)}
      footer={
        <>
          {tier && (
            <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
              {e.deleteTier}
            </button>
          )}
          <p className="err" role="alert">
            {!asking && error}
          </p>
          {!live && (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() => submit(false)}
            >
              {e.saveDraft}
            </button>
          )}
          <button className="btn primary" aria-disabled={pending !== null}>
            {live ? t.save : e.finishTier}
          </button>
        </>
      }
    >
      <NameField label={e.tierName} value={name} error={errors.name} onChange={change(setName)} />
      <PriceField
        label={messages.onboarding.price}
        currency={currency}
        value={price}
        error={errors.price}
        onChange={change(setPrice)}
      />
      {live && <p className="sub">{e.priceNote}</p>}
      <fieldset aria-describedby="benefits-hint benefits-error">
        <legend>{e.benefits}</legend>
        <p className="sub" id="benefits-hint">
          {e.benefitsHint}
        </p>
        {benefits.map((benefit, i) => (
          <div className="with-remove" key={i}>
            <input
              id={`benefit-${i}`}
              aria-label={e.benefit(i + 1)}
              placeholder={i ? '' : e.benefitExample}
              maxLength={BENEFIT_MAX}
              autoComplete="off"
              value={benefit}
              onChange={({ target }) =>
                change(setBenefits)(benefits.map((b, j) => (j === i ? target.value : b)))
              }
              aria-invalid={Boolean(errors.benefits) && i === 0}
            />
            {benefits.length > 1 && (
              <button
                type="button"
                className="icon-btn"
                aria-label={e.removeBenefit(i + 1)}
                onClick={() => {
                  change(setBenefits)(benefits.filter((_, j) => j !== i));
                  document.getElementById(`benefit-${Math.max(0, i - 1)}`)?.focus();
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            )}
          </div>
        ))}
        <p className="err" id="benefits-error">
          {errors.benefits}
        </p>
        {benefits.length < BENEFITS_MAX && (
          <button
            type="button"
            className="btn small self-start"
            onClick={() => {
              setBenefits([...benefits, '']);
              requestAnimationFrame(() => document.getElementById(`benefit-${benefits.length}`)?.focus());
            }}
          >
            <Icon name="plus" size={16} />
            {e.addBenefit}
          </button>
        )}
      </fieldset>
      {asking && tier && (
        <Confirm
          title={e.deleteTierTitle(tier.name)}
          text={error || e.deleteTierText}
          action={e.deleteTier}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `/tiers/${tier.id}`);
              close();
              refresh();
              say(e.tierDeleted);
            })
          }
        />
      )}
    </Sheet>
  );
}

export function ProductEditor({ id }: { id?: string }) {
  const messages = useMessages();
  const e = messages.area.editor;
  const { data, close, say, refresh } = useArea();
  const currency = data.creator.default_currency;
  const product = data.products.find((x) => x.id === id);
  const current = product?.prices.find((p) => p.currency === currency);

  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(current ? priceText(current.amount_minor) : '');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setDirty(true);
    setErrors({});
  };

  function submit() {
    const amount = parsePrice(price);
    const next: Errors = {
      ...(!name.trim() && { name: e.productNameMissing }),
      ...(!inRange(amount) && { price: messages.onboarding.priceInvalid }),
    };
    setErrors(next);
    if (firstError(next) || !inRange(amount)) return;
    void run('save', async () => {
      const others = (product?.prices ?? []).filter((p) => p !== current && p.model === 'fixed');
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        prices: [...others, { currency, amount_minor: amount, billing_interval: 'once' as const }].map(
          priceInput,
        ),
      };
      await (product
        ? api('PATCH', `/products/${product.id}`, body)
        : api('POST', '/products', { kind: 'file', ...body }));
      close();
      refresh();
      say(e.draftSaved);
    });
  }

  return (
    <Sheet
      title={product ? e.productTitle : e.newProduct}
      dirty={dirty}
      onSubmit={submit}
      footer={
        <>
          {product && (
            <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
              {e.deleteProduct}
            </button>
          )}
          <p className="err" role="alert">
            {!asking && error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {e.saveDraft}
          </button>
        </>
      }
    >
      <p className="notice">{e.productNote}</p>
      <NameField label={e.productName} value={name} error={errors.name} onChange={change(setName)} />
      <div className="field">
        <label htmlFor="product-text">{e.description}</label>
        <textarea
          id="product-text"
          rows={3}
          maxLength={PRODUCT_TEXT_MAX}
          value={description}
          onChange={({ target }) => change(setDescription)(target.value)}
        />
      </div>
      <PriceField
        label={e.price}
        currency={currency}
        value={price}
        error={errors.price}
        onChange={change(setPrice)}
      />
      {asking && product && (
        <Confirm
          title={e.deleteProductTitle(product.name)}
          text={error || e.deleteProductText}
          action={e.deleteProduct}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `/products/${product.id}`);
              close();
              refresh();
              say(e.productDeleted);
            })
          }
        />
      )}
    </Sheet>
  );
}
