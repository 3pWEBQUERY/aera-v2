'use client';
import { IMAGE_TYPES, NAME_MAX, suggestedPrices } from '@aera/core/onboarding';
import { useRef } from 'react';
import { formatPrice, parsePrice } from '@/lib/money';
import type { ImageDraft } from '../area/image-editor';
import { ColorPicker } from '../color-picker';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useUpload } from '../use-upload';
import { TILE_NAMES, typesOf, type Form, type Picture, type SetForm } from './form';

interface Props {
  form: Form;
  set: SetForm;
}

export function StepTypes({ form, set }: Props) {
  const t = useMessages().onboarding;
  return (
    <div className="tiles" role="group" aria-label={t.typeTitle}>
      {TILE_NAMES.map((tile) => {
        const on = form.tiles.includes(tile);
        return (
          <button
            key={tile}
            type="button"
            className="tile"
            aria-pressed={on}
            onClick={() => set({ tiles: on ? form.tiles.filter((x) => x !== tile) : [...form.tiles, tile] })}
          >
            <Icon name={tile as IconName} />
            <strong>{t.types[tile]}</strong>
            <span className="tick">
              <Icon name="ok" size={13} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function useTypeList(form: Form) {
  const t = useMessages().onboarding;
  const locale = useLocale();
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(form.tiles.map((x) => t.types[x]));
}

export function StepFeatures({ form, set, minor }: Props & { minor: boolean }) {
  const t = useMessages().onboarding;
  return (
    <div>
      {form.features
        .filter((f) => f.available)
        .map(({ key, enabled }) => (
          <label className="switch-row" key={key}>
            <Icon name={key as IconName} />
            <span>
              <strong>{t.features[key][0]}</strong>
              <small>{key === 'inbox' && minor ? t.inboxMinor : t.features[key][1]}</small>
            </span>
            <input
              className="switch"
              type="checkbox"
              role="switch"
              checked={enabled}
              onChange={({ target }) =>
                set({
                  features: form.features.map((f) => (f.key === key ? { ...f, enabled: target.checked } : f)),
                })
              }
            />
          </label>
        ))}
    </div>
  );
}

function ImagePicker({
  kind,
  value,
  onChange,
  onBusy,
  onAdjust,
}: {
  onAdjust?: (image: ImageDraft) => void;
  kind: 'cover' | 'avatar';
  value: Picture | null;
  onChange: (picture: Picture | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { onboarding: o, area } = useMessages();
  const input = useRef<HTMLInputElement>(null);
  const { busy, error, valid, upload } = useUpload('public_image');

  async function choose(file: File) {
    if (!valid(file)) return;
    if (onAdjust) {
      onBusy(true);
      const media = await upload(file);
      onBusy(false);
      if (media) onAdjust({ media_id: media.id });
      return;
    }
    // Die Vorschau zeigt das Bild sofort; gespeichert wird es, sobald es fertig aufbereitet ist.
    const url = URL.createObjectURL(file);
    onBusy(true);
    onChange({ id: value?.id ?? null, url });
    const media = await upload(file);
    onChange(media ? { id: media.id, url } : value);
    if (!media) URL.revokeObjectURL(url);
    onBusy(false);
  }

  return (
    <fieldset aria-describedby={`${kind}-state`}>
      <legend>{o[kind]}</legend>
      <div className={`picker ${kind}`}>
        <span className="picture">
          {value ? <img src={value.url} alt="" /> : <Icon name="art" size={22} />}
        </span>
        <span className="picker-side">
          <span className="actions start">
            <button
              type="button"
              className="btn"
              id={`${kind}-choose`}
              aria-disabled={busy}
              aria-label={`${o[kind]}: ${value ? o.change : o.choose}`}
              onClick={() => !busy && input.current?.click()}
            >
              {value ? o.change : o.choose}
            </button>
            {value?.id && onAdjust && !busy && (
              <button
                type="button"
                className="btn"
                onClick={() => onAdjust({ media_id: value.id!, crop: value.crop })}
              >
                {area.avatar.adjust}
              </button>
            )}
            {value && !busy && (
              <button
                type="button"
                className="btn quiet"
                aria-label={`${o[kind]}: ${o.remove}`}
                onClick={() => {
                  onChange(null);
                  document.getElementById(`${kind}-choose`)?.focus();
                }}
              >
                {o.remove}
              </button>
            )}
          </span>
          <span id={`${kind}-state`} role="status" className={error ? 'err' : 'sub'}>
            {error || (busy ? o.uploading : o.imageHint)}
          </span>
        </span>
        <input
          ref={input}
          type="file"
          hidden
          accept={IMAGE_TYPES.join(',')}
          data-testid={`${kind}-file`}
          onChange={({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (file) void choose(file);
          }}
        />
      </div>
    </fieldset>
  );
}

export function StepLook({
  form,
  set,
  onBusy,
  onAdjust,
}: Props & { onAdjust: (image: ImageDraft) => void; onBusy: (kind: string, busy: boolean) => void }) {
  const t = useMessages().onboarding;
  return (
    <>
      <ImagePicker
        kind="cover"
        value={form.cover}
        onChange={(cover) => set({ cover })}
        onBusy={(busy) => onBusy('cover', busy)}
      />
      <ImagePicker
        kind="avatar"
        onAdjust={onAdjust}
        value={form.avatar}
        onChange={(avatar) => set({ avatar })}
        onBusy={(busy) => onBusy('avatar', busy)}
      />
      <fieldset>
        <legend>{t.color}</legend>
        <ColorPicker value={form.color} onChange={(color) => set({ color })} />
        <p className="sub">{t.colorHint}</p>
      </fieldset>
    </>
  );
}

export type OfferErrors = { tierName?: string; price?: string };

export function StepOffer({ form, set, errors }: Props & { errors: OfferErrors }) {
  const t = useMessages().onboarding;
  const { offer } = form;
  const change = (next: Partial<Form['offer']>) => set({ offer: { ...offer, ...next } });
  const { price: suggested, prices } = suggestedPrices(typesOf(form.tiles));
  const amount = parsePrice(offer.price);
  return (
    <>
      {form.fromPatreon && <p className="notice good">{t.offerPatreon}</p>}
      <div className="tiles" role="group" aria-label={t.offerKind}>
        {(['tier', 'tips'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="tile"
            aria-pressed={offer.kind === kind}
            onClick={() => change({ kind })}
          >
            <Icon name={kind === 'tier' ? 'memberships' : 'tips'} />
            <span>
              <strong>{t[kind]}</strong>
              <small>{t[`${kind}Hint`]}</small>
            </span>
          </button>
        ))}
      </div>
      {offer.kind === 'tips' ? (
        <div className="note">
          <strong>{t.tipsInfoTitle}</strong>
          <p className="sub">{t.tipsInfo}</p>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="tier-name">{t.tierName}</label>
            <input
              id="tier-name"
              maxLength={NAME_MAX}
              autoComplete="off"
              value={offer.tierName}
              onChange={({ target }) => change({ tierName: target.value })}
              aria-invalid={Boolean(errors.tierName)}
              aria-describedby="tier-name-error"
            />
            <p className="err" id="tier-name-error">
              {errors.tierName}
            </p>
          </div>
          <div className="field">
            <label htmlFor="price">{t.price}</label>
            <span className="affix">
              <span className="before">CHF</span>
              <input
                id="price"
                inputMode="decimal"
                autoComplete="off"
                value={offer.price}
                onChange={({ target }) => change({ price: target.value })}
                aria-invalid={Boolean(errors.price)}
                aria-describedby="price-error"
              />
            </span>
            <p className="err" id="price-error">
              {errors.price}
            </p>
            <div className="choices" role="group" aria-label={t.priceIdeas}>
              {prices.map((minor) => (
                <button
                  key={minor}
                  type="button"
                  aria-pressed={amount === minor}
                  onClick={() => change({ price: String(minor / 100) })}
                >
                  {formatPrice(minor)}
                  {minor === suggested && ` · ${t.suggested}`}
                </button>
              ))}
            </div>
          </div>
          <div className="note between">
            {amount ? (
              <>
                <span>
                  {t.net}
                  <small>{t.netHint}</small>
                </span>
                <strong>{t.perMonth(formatPrice(Math.round(amount * 0.95)))}</strong>
              </>
            ) : (
              <span>{t.netEmpty}</span>
            )}
          </div>
        </>
      )}
    </>
  );
}
