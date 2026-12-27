'use client';
import {
  FIELDS_MAX,
  REQUEST_DECISION_DAYS,
  REQUEST_KINDS,
  type RequestField,
  type RequestKind,
} from '@aera/core/requests';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import type { RequestType } from '@/lib/types';
import { useArea } from '../area/area';
import { PriceField } from '../area/offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from '../area/other-prices';
import { inRange } from '../area/price-range';
import { Confirm, Sheet } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

const TYPES = ['short', 'long', 'link'] as const;
const DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30];

export const OFFERS = '/studio/anfragen/angebote';

/** Angebot für Wunsch-Anfragen: Art, Fragen, Preis und Frist (D-6). */
export function RequestOfferEditor({
  onClose,
  offer,
  sponsor = false,
}: {
  onClose?: () => void;
  offer?: RequestType;
  sponsor?: boolean;
}) {
  const de = useLocale() === 'de';
  const { requests, area, onboarding } = useMessages();
  const t = requests.studio;
  const { data, say, refresh } = useArea();
  const router = useRouter();
  const main = data.creator.default_currency;
  const paid = data.payout.status === 'active';
  const presets = (kind: RequestKind): RequestField[] =>
    t.presets[kind].map((label, i) => ({
      id: crypto.randomUUID(),
      label,
      type:
        kind === 'feedback' && i === 0
          ? 'link'
          : kind !== 'feedback' && i < 2 && kind !== 'other'
            ? 'short'
            : 'long',
      required: i === 0,
    }));
  const [kind, setKind] = useState<RequestKind>(offer?.kind ?? (sponsor ? 'other' : 'video'));
  const [title, setTitle] = useState(
    offer?.title ?? (sponsor ? (de ? 'Gesponserter Beitrag' : 'Sponsored post') : t.titles.video),
  );
  const [description, setDescription] = useState(offer?.description ?? '');
  const [days, setDays] = useState(offer?.delivery_days ?? 7);
  const [fields, setFields] = useState<RequestField[]>(offer?.fields ?? []);
  // Zufällige Kennungen entstehen erst im Browser, sonst weicht er vom Server ab.
  useEffect(() => {
    if (!offer)
      setFields(
        sponsor
          ? [
              {
                id: 'brand',
                type: 'short',
                required: true,
                label: de ? 'Marke oder Unternehmen' : 'Brand or company',
              },
              {
                id: 'brief',
                type: 'long',
                required: true,
                label: de
                  ? 'Was soll der Beitrag zeigen und wen möchtest du erreichen?'
                  : 'What should the post show and who is it for?',
              },
              {
                id: 'site',
                type: 'link',
                required: false,
                label: de ? 'Produktseite oder Briefing' : 'Product page or brief',
              },
              {
                id: 'timing',
                type: 'short',
                required: false,
                label: de ? 'Gewünschter Zeitraum' : 'Preferred dates',
              },
            ]
          : presets('video'),
      );
  }, []);
  /** Titel und Fragen kamen von der Vorlage und dürfen mit der Art wechseln. */
  const [fresh, setFresh] = useState(!offer);
  const own = offer?.prices.find((price) => price.currency === main);
  const [price, setPrice] = useState(own ? priceText(own.amount_minor) : '');
  const [others, setOthers] = useState(() =>
    otherPriceForm(
      (offer?.prices ?? []).map((p) => ({ ...p, model: 'fixed', billing_interval: 'once' })),
      main,
    ),
  );
  const [published, setPublished] = useState(offer ? offer.status === 'published' : paid);
  const [errors, setErrors] = useState<{ title?: string; price?: string; field?: string }>({});
  const [wrong, setWrong] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<'delete' | 'leave' | null>(null);
  const { run, pending, error } = useAction();
  const change =
    <T,>(set: (value: T) => void, touched = false) =>
    (value: T) => {
      setDirty(true);
      if (touched) setFresh(false);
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
    else router.replace(sponsor ? '/studio/erweiterungen?bereich=sponsoring' : OFFERS);
    refresh();
  };
  const pick = (next: RequestKind) => {
    change(setKind)(next);
    if (!fresh) return;
    setTitle(t.titles[next]);
    setFields(presets(next));
  };
  const setField = (id: string, part: Partial<RequestField>) =>
    change(setFields, true)(fields.map((field) => (field.id === id ? { ...field, ...part } : field)));

  const save = () => {
    const amount = parsePrice(price);
    const other = readOtherPrices(others);
    const empty = fields.find((field) => !field.label.trim());
    const found = {
      title: title.trim() ? undefined : t.titleMissing,
      field: empty?.id,
      // Ein Entwurf darf noch ohne Preis sein.
      price: inRange(amount) || (!published && !price.trim()) ? undefined : onboarding.priceInvalid,
    };
    setErrors(found);
    setWrong(other.wrong);
    const first = found.title
      ? 'request-title'
      : empty
        ? `question-${empty.id}`
        : found.price
          ? 'request-price'
          : other.wrong[0];
    if (first) return document.getElementById(first)?.focus();
    void run('save', async () => {
      const body = {
        kind,
        title: title.trim(),
        description: description.trim() || null,
        delivery_days: days,
        fields: fields.map((field) => ({ ...field, label: field.label.trim() })),
        prices: [
          ...(inRange(amount) ? [{ currency: main, amount_minor: amount }] : []),
          ...other.prices.map(({ currency, amount_minor }) => ({ currency, amount_minor })),
        ],
        published,
      };
      await (offer ? api('PUT', `/request-types/${offer.id}`, body) : api('POST', '/request-types', body));
      say(t.saved);
      leave();
    });
  };
  const formFields = (
    <>
      <div className="inner">
        <fieldset>
          <legend>{t.kind}</legend>
          <div className="radios">
            {REQUEST_KINDS.map((value) => (
              <label key={value}>
                <input type="radio" name="kind" checked={kind === value} onChange={() => pick(value)} />
                {requests.kind[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="request-title">{t.title}</label>
          <input
            id="request-title"
            maxLength={80}
            autoComplete="off"
            value={title}
            onChange={({ target }) => change(setTitle, true)(target.value)}
            aria-invalid={Boolean(errors.title)}
            aria-describedby="request-title-error"
          />
          <p className="err" id="request-title-error">
            {errors.title}
          </p>
        </div>
        <div className="field">
          <label htmlFor="request-description">{t.description}</label>
          <textarea
            id="request-description"
            rows={3}
            maxLength={600}
            value={description}
            onChange={({ target }) => change(setDescription)(target.value)}
            aria-describedby="request-description-hint"
          />
          <small id="request-description-hint">{t.descriptionHint}</small>
        </div>
      </div>
      <div className="inner" role="group" aria-labelledby="request-form">
        <div>
          <h2 id="request-form">{t.form}</h2>
          <p className="sub">{t.formText}</p>
        </div>
        {fields.map((field, i) => (
          <div className="question" key={field.id}>
            <div className="field">
              <label htmlFor={`question-${field.id}`}>{t.question(i + 1)}</label>
              <input
                id={`question-${field.id}`}
                maxLength={120}
                autoComplete="off"
                value={field.label}
                onChange={({ target }) => setField(field.id, { label: target.value })}
                aria-invalid={errors.field === field.id}
                aria-describedby={`question-${field.id}-error`}
              />
              <p className="err" id={`question-${field.id}-error`}>
                {errors.field === field.id && t.questionMissing}
              </p>
            </div>
            <div className="question-tools">
              <select
                aria-label={t.questionType(i + 1)}
                value={field.type}
                onChange={({ target }) =>
                  setField(field.id, { type: TYPES.find((type) => type === target.value)! })
                }
              >
                {TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t.types[type]}
                  </option>
                ))}
              </select>
              <label className="check">
                <input
                  type="checkbox"
                  aria-label={t.requiredLabel(i + 1)}
                  checked={field.required}
                  onChange={({ target }) => setField(field.id, { required: target.checked })}
                />
                <span>{t.required}</span>
              </label>
              <button
                type="button"
                className="icon-btn"
                aria-label={t.removeQuestion(i + 1)}
                onClick={() => {
                  change(setFields, true)(fields.filter(({ id }) => id !== field.id));
                  document.getElementById('add-question')?.focus();
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          id="add-question"
          className="btn small self-start"
          aria-disabled={fields.length >= FIELDS_MAX}
          onClick={() => {
            if (fields.length < FIELDS_MAX)
              change(
                setFields,
                true,
              )([...fields, { id: crypto.randomUUID(), label: '', type: 'short', required: false }]);
          }}
        >
          <Icon name="plus" size={16} />
          {t.addQuestion}
        </button>
      </div>
      <div className="inner">
        <PriceField
          id="request-price"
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
        <div className="field">
          <label htmlFor="request-days">{t.deliveryDays}</label>
          <select
            id="request-days"
            value={days}
            onChange={({ target }) => change(setDays)(Number(target.value))}
            aria-describedby="request-days-hint"
          >
            {[...new Set([...DAYS, days])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {t.dayCount(n)}
                </option>
              ))}
          </select>
          <small id="request-days-hint">{t.deliveryHint(Math.min(days, REQUEST_DECISION_DAYS))}</small>
        </div>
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
      </div>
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
        <div className="broadcast-form">{formFields}</div>
      </Sheet>
    );
  return (
    <Shell view="requests" title={t.edit} back={{ href: OFFERS, label: t.offers }}>
      <form
        className="panel broadcast-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        {formFields}
        <div className="inner">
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
              await api('DELETE', `/request-types/${offer!.id}`);
              say(t.deleted);
              leave();
            }).then(() => setAsking(null))
          }
        />
      )}
    </Shell>
  );
}
