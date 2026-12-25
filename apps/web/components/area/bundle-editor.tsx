'use client';
import { PRODUCT_TEXT_MAX } from '@aera/core/page';
import { BUNDLE_MAX, BUNDLE_MIN } from '@aera/core/passes';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { Bundle } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { BundlePartners, useInviteError, type Invite } from './bundle-partners';
import { NameField, PriceField } from './offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from './other-prices';
import { inRange } from './price-range';
import { Cover } from './product-editor';
import { Sheet } from './sheet';

type Errors = { name?: string; contents?: string; partners?: string; price?: string };
/** Felder in der Reihenfolge, in der sie stehen. */
const FIELDS: [keyof Errors, string][] = [
  ['name', 'offer-name'],
  ['contents', 'bundle-products'],
  ['partners', 'bundle-partner-to'],
  ['price', 'bundle-price'],
];

/** Mehrere Produkte und Kurse zu einem gemeinsamen Preis (E-9). */
export function BundleEditor({ id }: { id?: string }) {
  const messages = useMessages();
  const t = messages.packs;
  const a = messages.area;
  const e = a.editor;
  const { data, close, say, refresh } = useArea();
  const currency = data.creator.default_currency;
  const bundle = data.bundles.find((x) => x.id === id);
  const live = bundle?.status === 'published';
  const amount = bundle?.prices.find((p) => p.currency === currency)?.amount_minor;

  const [name, setName] = useState(bundle?.name ?? '');
  const [description, setDescription] = useState(bundle?.description ?? '');
  const [cover, setCover] = useState(bundle?.cover?.media_id ?? null);
  const [chosen, setChosen] = useState(() => [...(bundle?.product_ids ?? []), ...(bundle?.course_ids ?? [])]);
  const [price, setPrice] = useState(amount ? priceText(amount) : '');
  const [others, setOthers] = useState(() => otherPriceForm(bundle?.prices ?? [], currency));
  const [wrong, setWrong] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  /** Noch nicht übernommene Eingabe; beim Speichern zählt sie mit. */
  const [draft, setDraft] = useState<Invite>({ to: '', percent: '' });
  const { run, pending, error } = useAction();
  const inviteError = useInviteError();
  const picture = useUpload('public_image');
  const saved = useRef(bundle?.id);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
      setWrong([]);
    };
  // Was schon im Bundle steckt, bleibt wählbar, auch wenn es gerade nicht im Shop steht.
  const offered = <T extends { id: string; status: string }>(items: T[], inside: string[] = []) =>
    items.filter((item) => item.status === 'published' || inside.includes(item.id));
  const products = offered(
    data.products.filter((p) => !p.goods),
    bundle?.product_ids,
  );
  const courses = offered(data.courses, bundle?.course_ids);
  const contents = [...products, ...courses];
  const ready = contents.filter((item) => chosen.includes(item.id) && item.status === 'published');
  const singles = contents
    .filter((item) => chosen.includes(item.id))
    .map((item) => item.prices.find((p) => p.currency === currency && p.model === 'fixed')?.amount_minor);
  const sum = singles.reduce<number | null>((all, one) => (all === null || !one ? null : all + one), 0);

  const partners = (bundle?.partners ?? []).filter(({ id }) => !removed.includes(id));

  const cut = [
    ...partners.map((row) => row.share_bps),
    ...[...invites, draft].map(({ percent }) => parsePrice(percent) ?? 0),
  ].reduce((all, one) => all + one, 0);

  function submit(finish: boolean) {
    if (picture.busy) return;
    const asked = draft.to.trim() || draft.percent.trim() ? [...invites, draft] : invites;
    const joint = asked.length + partners.length > 0;
    const main = parsePrice(price);
    const other = readOtherPrices(others);
    const next: Errors = {
      ...(!name.trim() && { name: t.nameMissing }),
      ...(chosen.length > BUNDLE_MAX
        ? { contents: t.contentsMany }
        : finish &&
          (ready.length < (joint ? 1 : BUNDLE_MIN) || ready.length < chosen.length) && {
            contents: joint ? t.contentsOwn : t.contentsMissing,
          }),
      ...(asked.length > invites.length && inviteError(draft) && { partners: inviteError(draft) }),
      ...((finish || price.trim()) && !inRange(main) && { price: t.amountMissing }),
    };
    setErrors(next);
    setWrong(other.wrong);
    const first = FIELDS.find(([key]) => next[key])?.[1] ?? other.wrong[0];
    if (first) return document.getElementById(first)?.focus();
    void run('save', async () => {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        cover_media_id: cover,
        product_ids: chosen.filter((id) => !courses.some((course) => course.id === id)),
        course_ids: chosen.filter((id) => courses.some((course) => course.id === id)),
        prices: inRange(main)
          ? [{ currency, amount_minor: main }, ...other.prices].map(({ currency, amount_minor }) => ({
              currency,
              amount_minor,
              model: 'fixed',
              billing_interval: 'once',
            }))
          : [],
      };
      const status = finish && { status: 'published' };
      // Scheitert ein späterer Schritt, legt ein neuer Versuch kein zweites Bundle an und lädt niemanden nochmals ein.
      if (!saved.current) {
        const { id } = await api<Bundle>('POST', '/bundles', { ...body, ...(!joint && status) });
        saved.current = id;
      }
      const path = `/bundles/${saved.current}`;
      for (const id of removed) {
        await api('DELETE', `${path}/partners/${id}`);
        setRemoved((list) => list.filter((one) => one !== id));
        refresh();
      }
      let open = asked;
      setInvites(open);
      setDraft({ to: '', percent: '' });
      for (const invite of asked) {
        try {
          await api('POST', `${path}/partners`, {
            to: invite.to.trim(),
            share_bps: parsePrice(invite.percent),
          });
        } catch (err) {
          const [code] = err instanceof ApiError ? Object.values(err.fields) : [];
          if (!code) throw err;
          setErrors({
            partners: `${invite.to}: ${messages.splits.wrong[code] ?? messages.splits.wrong.not_found}`,
          });
          document.getElementById('bundle-partner-to')?.focus();
          return;
        }
        open = open.filter((one) => one !== invite);
        setInvites(open);
      }
      await api('PATCH', path, { ...body, ...status });
      close();
      refresh();
      say(
        live
          ? e.saved
          : !finish
            ? e.draftSaved
            : asked.length || partners.some((row) => row.status === 'invited')
              ? t.invited
              : data.creator.status === 'published' && data.state.paid_offers_visible
                ? t.live
                : t.ready,
      );
    });
  }
  const setStatus = (status: string) => api('PATCH', `/bundles/${bundle!.id}`, { status });
  const hide = () =>
    run('hide', async () => {
      await setStatus('draft');
      close();
      refresh();
      say(t.hidden, () => void setStatus('published').then(refresh, () => {}));
    });
  const remove = () =>
    run('delete', async () => {
      await api('DELETE', `/bundles/${bundle!.id}`);
      close();
      refresh();
      say(t.deleted);
    });

  return (
    <Sheet
      title={bundle ? t.editBundle : t.newBundle}
      dirty={dirty}
      onSubmit={() => submit(true)}
      side={
        <>
          <fieldset>
            <legend>{e.price}</legend>
            <PriceField
              id="bundle-price"
              label={messages.checkout.amount}
              currency={currency}
              value={price}
              error={errors.price}
              onChange={change(setPrice)}
            />
            {cut > 0 && <p className="sub">{t.partnersCut(String(cut / 100))}</p>}
            {sum !== null && sum > 0 && !cut && <p className="sub">{t.single(formatPrice(sum, currency))}</p>}
            {partners.some(({ status }) => status === 'active') && <p className="sub">{t.priceNote}</p>}
          </fieldset>
          <OtherPrices
            value={others}
            main={{ price, suggested: '' }}
            wrong={wrong}
            onChange={change(setOthers)}
          />
          {!data.state.paid_offers_visible && <p className="sub">{t.payoutFirst}</p>}
        </>
      }
      footer={
        <>
          {bundle && (
            <button type="button" className="btn quiet start" onClick={remove}>
              {t.delete}
            </button>
          )}
          <p className="err" role="alert">
            {error}
          </p>
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null || picture.busy}
            onClick={() => (live ? hide() : submit(false))}
          >
            {live ? t.hide : e.saveDraft}
          </button>
          <button className="btn primary" aria-disabled={pending !== null || picture.busy}>
            {live ? a.save : e.publish}
          </button>
        </>
      }
    >
      <NameField label={t.name} value={name} error={errors.name} onChange={change(setName)} />
      <fieldset aria-describedby="bundle-hint bundle-products-error">
        <legend>{t.contents}</legend>
        <p className="sub" id="bundle-hint">
          {cut ? t.contentsHintJoint : t.contentsHint}
          {live && ` ${t.contentsNote}`}
        </p>
        {contents.map((item, i) => (
          <label className="check" key={item.id}>
            <input
              id={i ? undefined : 'bundle-products'}
              type="checkbox"
              checked={chosen.includes(item.id)}
              onChange={({ target }) =>
                change(setChosen)(target.checked ? [...chosen, item.id] : chosen.filter((x) => x !== item.id))
              }
            />
            <span>
              {item.name}
              {i >= products.length && <span className="sub"> · {messages.payments.kind.course}</span>}
              {item.status !== 'published' && <small>{a.isDraft}</small>}
            </span>
          </label>
        ))}
        <p className="err" id="bundle-products-error">
          {errors.contents}
        </p>
      </fieldset>
      <BundlePartners
        partners={partners}
        invites={invites}
        draft={draft}
        error={errors.partners}
        onRemove={(id) => change(setRemoved)([...removed, id])}
        onInvites={change(setInvites)}
        onDraft={change(setDraft)}
        onError={(text) => setErrors({ partners: text })}
      />
      <div className="field">
        <label htmlFor="bundle-text">{e.description}</label>
        <textarea
          id="bundle-text"
          rows={4}
          maxLength={PRODUCT_TEXT_MAX}
          value={description}
          onChange={({ target }) => change(setDescription)(target.value)}
        />
      </div>
      <Cover value={cover} picture={picture} onChange={change(setCover)} />
    </Sheet>
  );
}
