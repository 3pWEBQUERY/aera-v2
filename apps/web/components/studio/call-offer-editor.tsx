'use client';
import { BOOKING_MINUTES } from '@aera/core/booking';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { CallType } from '@/lib/types';
import { useArea } from '../area/area';
import { PriceField } from '../area/offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from '../area/other-prices';
import { inRange } from '../area/price-range';
import { Confirm, Sheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Shell } from './shell';

export const CALL_OFFERS = '/studio/calls/angebote';

/** Angebot für Video-Calls: Titel, Dauer und Preis (D-7). */
export function CallOfferEditor({ onClose, offer }: { onClose?: () => void; offer?: CallType }) {
  const { calls, area, onboarding } = useMessages();
  const t = calls.studio;
  const { data, say, refresh } = useArea();
  const router = useRouter();
  const main = data.creator.default_currency;
  const paid = data.payout.status === 'active';
  const [title, setTitle] = useState(offer?.title ?? '');
  const [description, setDescription] = useState(offer?.description ?? '');
  const [minutes, setMinutes] = useState(offer?.minutes ?? 30);
  const own = offer?.prices.find((price) => price.currency === main);
  const [price, setPrice] = useState(own ? priceText(own.amount_minor) : '');
  const [others, setOthers] = useState(() =>
    otherPriceForm(
      (offer?.prices ?? []).map((p) => ({ ...p, model: 'fixed', billing_interval: 'once' })),
      main,
    ),
  );
  const [published, setPublished] = useState(offer ? offer.status === 'published' : paid);
  const [errors, setErrors] = useState<{ title?: string; price?: string }>({});
  const [wrong, setWrong] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<'delete' | 'leave' | null>(null);
  const { run, pending, error } = useAction();
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setDirty(true);
      setErrors({});
      setWrong([]);
      set(value);
    };
  useEffect(() => {
    if (!dirty || !offer) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty, offer]);

  const leave = () => {
    setDirty(false);
    if (onClose) onClose();
    else router.replace(CALL_OFFERS);
    refresh();
  };
  const save = () => {
    const amount = parsePrice(price);
    const other = readOtherPrices(others);
    const found = {
      title: title.trim() ? undefined : t.titleMissing,
      // Ein Entwurf darf noch ohne Preis sein.
      price: inRange(amount) || (!published && !price.trim()) ? undefined : onboarding.priceInvalid,
    };
    setErrors(found);
    setWrong(other.wrong);
    const first = found.title ? 'call-title' : found.price ? 'call-price' : other.wrong[0];
    if (first) return document.getElementById(first)?.focus();
    void run('save', async () => {
      const body = {
        title: title.trim(),
        description: description.trim() || null,
        minutes,
        prices: [
          ...(inRange(amount) ? [{ currency: main, amount_minor: amount }] : []),
          ...other.prices.map(({ currency, amount_minor }) => ({ currency, amount_minor })),
        ],
        published,
      };
      await (offer ? api('PUT', `/booking-types/${offer.id}`, body) : api('POST', '/booking-types', body));
      say(t.saved);
      leave();
    });
  };
  const fields = (
    <>
      <div className="field">
        <label htmlFor="call-title">{t.title}</label>
        <input
          id="call-title"
          maxLength={80}
          autoComplete="off"
          value={title}
          onChange={({ target }) => change(setTitle)(target.value)}
          aria-invalid={Boolean(errors.title)}
          aria-describedby="call-title-hint call-title-error"
        />
        <small id="call-title-hint">{t.titleHint}</small>
        <p className="err" id="call-title-error">
          {errors.title}
        </p>
      </div>
      <div className="field">
        <label htmlFor="call-description">{t.description}</label>
        <textarea
          id="call-description"
          rows={3}
          maxLength={600}
          value={description}
          onChange={({ target }) => change(setDescription)(target.value)}
          aria-describedby="call-description-hint"
        />
        <small id="call-description-hint">{t.descriptionHint}</small>
      </div>
      <div className="field">
        <label htmlFor="call-minutes">{t.minutes}</label>
        <select
          id="call-minutes"
          value={minutes}
          onChange={({ target }) => change(setMinutes)(Number(target.value))}
        >
          {BOOKING_MINUTES.map((n) => (
            <option key={n} value={n}>
              {calls.duration(n)}
            </option>
          ))}
        </select>
      </div>
      <PriceField
        id="call-price"
        label={t.price}
        currency={main}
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
      <label className="check">
        <input
          type="checkbox"
          checked={published}
          disabled={!paid && !published}
          onChange={({ target }) => change(setPublished)(target.checked)}
        />
        <span>
          <strong>{t.publish}</strong>
          <small>{paid ? t.publishText : t.publishPayout}</small>
        </span>
      </label>
    </>
  );
  if (!offer)
    return (
      <Sheet
        title={t.create}
        dirty={dirty}
        cancel
        onSubmit={save}
        onClose={leave}
        footer={
          <>
            <p className="err" role="alert">
              {error}
            </p>
            <button className="btn primary" disabled={!!pending}>
              {t.save}
            </button>
          </>
        }
      >
        <div className="broadcast-form">
          <div className="inner">{fields}</div>
        </div>
      </Sheet>
    );
  return (
    <Shell view="calls" title={t.edit} back={{ href: CALL_OFFERS, label: t.offers }}>
      <form
        className="panel broadcast-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        <div className="inner">
          {fields}
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            {offer && (
              <button type="button" className="btn quiet" onClick={() => setAsking('delete')}>
                {t.delete}
              </button>
            )}
            <button type="button" className="btn" onClick={() => (dirty ? setAsking('leave') : leave())}>
              {area.cancel}
            </button>
            <button className="btn primary" aria-disabled={pending !== null}>
              {t.save}
            </button>
          </div>
        </div>
      </form>
      {asking === 'leave' && (
        <Confirm
          title={area.editor.discardTitle}
          text={area.editor.discardText}
          action={area.editor.discard}
          pending={false}
          onClose={() => setAsking(null)}
          onConfirm={leave}
        />
      )}
      {asking === 'delete' && (
        <Confirm
          title={t.deleteTitle}
          text={t.deleteText}
          action={t.delete}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void run('delete', async () => {
              await api('DELETE', `/booking-types/${offer!.id}`);
              say(t.deleted);
              leave();
            }).then(() => setAsking(null))
          }
        />
      )}
    </Shell>
  );
}
