'use client';
import { afterFee, FEES } from '@aera/core/fees';
import { NAME_MAX } from '@aera/core/onboarding';
import { BENEFIT_MAX, BENEFITS_MAX, TRIAL_TEXT_MAX } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { Price, Tier } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useUpload } from '../use-upload';
import { useAction } from '../use-action';
import { useArea } from './area';
import { monthlyPrice } from './offers';
import { OtherPrices, otherPriceForm, readOtherPrices } from './other-prices';
import { inRange } from './price-range';
import { Confirm, Sheet } from './sheet';
import { TierImage, type TierPicture } from './tier-image';

type Errors = { name?: string; price?: string; benefits?: string };
const TRIALS = [3, 7, 14];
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

export function NameField({
  label,
  required,
  max = NAME_MAX,
  value,
  error,
  onChange,
}: {
  label: string;
  required?: boolean;
  max?: number;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={FIELDS.name} className={required ? 'product-required' : undefined}>
        {label}
      </label>
      <input
        id={FIELDS.name}
        required={required}
        maxLength={max}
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
  required,
  label,
  currency,
  value,
  error,
  onChange,
}: {
  id?: string;
  required?: boolean;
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
        <label htmlFor={id} className={required ? 'product-required' : undefined}>
          {label}
        </label>
        <span className="affix">
          <span className="before">{currency}</span>
          <input
            id={id}
            required={required}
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

export function TierEditor({ id, first }: { id?: string; first?: Tier }) {
  const messages = useMessages();
  const t = messages.area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const currency = data.creator.default_currency;
  const tier = data.tiers.find((x) => x.id === id) ?? first;
  const current = tier && monthlyPrice(tier, currency);
  const live = tier?.status === 'published';

  const [name, setName] = useState(tier?.name ?? '');
  const [price, setPrice] = useState(current ? priceText(current.amount_minor) : '');
  const [others, setOthers] = useState(() =>
    otherPriceForm(tier?.prices.filter((p) => p.billing_interval === 'month') ?? [], currency),
  );
  const [wrong, setWrong] = useState<string[]>([]);
  const [benefits, setBenefits] = useState(tier?.benefits.length ? tier.benefits : ['']);
  const [trial, setTrial] = useState(tier?.trial_days ?? 0);
  const [trialText, setTrialText] = useState(tier?.trial_text ?? '');
  const [picture, setPicture] = useState<TierPicture>({
    image: tier?.image ?? null,
    image_placement: tier?.image_placement ?? 'top',
  });
  const upload = useUpload('public_image');
  const [giftable, setGiftable] = useState(tier?.giftable ?? true);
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
      setWrong([]);
    };

  const amount = parsePrice(price);
  const list = benefits.map((b) => b.trim()).filter(Boolean);
  const trialFields = { trial_days: trial || null, trial_text: trial ? trialText.trim() || null : null };
  const busy = pending !== null || upload.busy;

  function submit(finish: boolean) {
    if (busy) return;
    const next: Errors = {
      ...(!name.trim() && { name: messages.onboarding.tierNameMissing }),
      ...((finish || price.trim()) && !inRange(amount) && { price: messages.onboarding.priceInvalid }),
      ...(finish && !list.length && { benefits: e.benefitMissing }),
    };
    const other = readOtherPrices(others);
    setErrors(next);
    setWrong(other.wrong);
    if (firstError(next)) return;
    if (other.wrong[0]) {
      document.getElementById(other.wrong[0])?.focus();
      return;
    }
    void run('save', async () => {
      const yearly = (tier?.prices ?? []).filter((p) => p.billing_interval !== 'month');
      const body = {
        name: name.trim(),
        benefits: list,
        ...trialFields,
        image_media_id: picture.image?.media_id ?? null,
        image_placement: picture.image_placement,
        image_crop: picture.image?.crop,
        giftable,
        status: finish ? 'published' : 'draft',
        prices: [
          ...yearly.map(priceInput),
          ...(inRange(amount)
            ? [{ currency, amount_minor: amount }, ...other.prices].map((p) =>
                priceInput({ ...p, billing_interval: 'month' }),
              )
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
      side={
        <TierImage
          value={picture}
          onChange={change(setPicture)}
          upload={upload}
          preview={{
            id,
            name: name.trim() || e.tierName,
            amount: inRange(amount) ? amount : null,
            benefits: list,
            giftable: giftable && !tier?.member_limit,
            ...trialFields,
          }}
        />
      }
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
            <button type="button" className="btn" aria-disabled={busy} onClick={() => submit(false)}>
              {e.saveDraft}
            </button>
          )}
          <button className="btn primary" aria-disabled={busy}>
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
      <OtherPrices
        value={others}
        main={{ price, suggested: '' }}
        wrong={wrong}
        onChange={change(setOthers)}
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
      <div className="field">
        <label htmlFor="offer-trial">{messages.trial.field}</label>
        <select
          id="offer-trial"
          value={trial}
          aria-describedby="offer-trial-hint"
          onChange={({ target }) => change(setTrial)(Number(target.value))}
        >
          <option value={0}>{messages.trial.none}</option>
          {[...new Set([...TRIALS, ...(trial ? [trial] : [])])]
            .sort((a, b) => a - b)
            .map((days) => (
              <option key={days} value={days}>
                {messages.trial.days(days)}
              </option>
            ))}
        </select>
        <p className="sub" id="offer-trial-hint">
          {messages.trial.hint}
        </p>
      </div>
      {trial > 0 && (
        <div className="field">
          <label htmlFor="offer-trial-text">{messages.trial.text}</label>
          <input
            id="offer-trial-text"
            value={trialText}
            maxLength={TRIAL_TEXT_MAX}
            placeholder={messages.trial.offer(trial)}
            aria-describedby="offer-trial-text-hint"
            onChange={({ target }) => change(setTrialText)(target.value)}
          />
          <p className="sub" id="offer-trial-text-hint">
            {messages.trial.textHint}
          </p>
        </div>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={giftable}
          aria-describedby="offer-gift-hint"
          onChange={({ target }) => change(setGiftable)(target.checked)}
        />
        <span>
          {messages.gifts.allow}
          <small id="offer-gift-hint">{messages.gifts.allowHint}</small>
        </span>
      </label>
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
