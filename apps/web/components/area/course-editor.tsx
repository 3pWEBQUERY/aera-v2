'use client';
import { COURSE_TEXT_MAX } from '@aera/core/courses';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { salesFields } from '@/lib/sales';
import type { Course } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { NameField } from './offer-editors';
import { OtherPrices, otherPriceForm, readOtherPrices } from './other-prices';
import { Cover } from './product-editor';
import { OncePrice, useOncePrice, type PriceForm } from './sales-fields';
import { Confirm, Sheet } from './sheet';

type Errors = { name?: string; price?: string; suggested?: string };
/** Felder in der Reihenfolge, in der sie stehen. */
const FIELDS: [keyof Errors, string][] = [
  ['name', 'offer-name'],
  ['price', 'course-price'],
  ['suggested', 'course-suggested'],
];

/** Name, Bild und Verkauf eines Kurses (K-1, K-4). Module und Lektionen stehen auf seiner eigenen Seite. */
export function CourseEditor({ course, onClose }: { course?: Course; onClose: () => void }) {
  const { area, courses } = useMessages();
  const t = courses.studio;
  const router = useRouter();
  const { data, say, refresh } = useArea();
  const currency = data.creator.default_currency;
  const [name, setName] = useState(course?.name ?? '');
  const [description, setDescription] = useState(course?.description ?? '');
  const [cover, setCover] = useState(course?.cover?.media_id ?? null);
  const [certificate, setCertificate] = useState(course?.certificate ?? false);
  const [tiers, setTiers] = useState(course?.tier_ids ?? []);
  // Solange es noch keinen Weg in den Kurs gibt, steht der Preis schon bereit.
  const [single, setSingle] = useState(!course || course.prices.length > 0 || !course.tier_ids.length);
  const [price, setPrice] = useState<PriceForm>(() => salesFields({ prices: course?.prices }, [], currency));
  const once = useOncePrice(price);
  const [others, setOthers] = useState(() => otherPriceForm(course?.prices ?? [], currency));
  const [wrong, setWrong] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const picture = useUpload('public_image');
  const live = course?.status === 'published';
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
      setWrong([]);
    };
  const offered = data.tiers.filter((tier) => tier.status !== 'archived' || tiers.includes(tier.id));

  function submit() {
    if (picture.busy) return;
    const other = readOtherPrices(others, price.free);
    const next: Errors = {
      ...(!name.trim() && { name: t.nameMissing }),
      // Ein Entwurf darf noch ohne Preis sein.
      ...(single && once.errors(live)),
    };
    const bad = single ? other.wrong : [];
    setErrors(next);
    setWrong(bad);
    const first = FIELDS.find(([key]) => next[key])?.[1] ?? bad[0];
    if (first) return document.getElementById(first)?.focus();
    void run('save', async () => {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        cover_media_id: cover,
        certificate,
        tier_ids: tiers,
        prices: single
          ? once.price
              .flatMap((main) => [main, ...other.prices.map((p) => ({ ...main, ...p }))])
              .map(({ currency, model, amount_minor, suggested_minor, billing_interval }) => ({
                currency,
                model,
                amount_minor,
                suggested_minor,
                billing_interval,
              }))
          : [],
      };
      const { id } = await (course
        ? api<Course>('PATCH', `/courses/${course.id}`, body)
        : api<Course>('POST', '/courses', body));
      if (!course) return router.push(`/studio/kurse/${id}`);
      onClose();
      refresh();
      say(t.saved);
    });
  }
  const remove = () =>
    run('delete', async () => {
      await api('DELETE', `/courses/${course!.id}`);
      say(t.deleted);
      router.push('/studio/kurse');
    });

  return (
    <Sheet
      title={course ? t.editTitle : t.newTitle}
      dirty={dirty && pending !== 'delete'}
      onSubmit={submit}
      onClose={onClose}
      side={
        <>
          <fieldset>
            <legend>{t.sale}</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={single}
                onChange={({ target }) => change(setSingle)(target.checked)}
              />
              <span>{t.single}</span>
            </label>
            {single && (
              <OncePrice
                id="course"
                value={price}
                errors={errors}
                onChange={(part) => change(setPrice)({ ...price, ...part })}
              />
            )}
          </fieldset>
          {single && (
            <OtherPrices
              value={others}
              main={price}
              free={price.free}
              wrong={wrong}
              onChange={change(setOthers)}
            />
          )}
          {single && !data.state.paid_offers_visible && <p className="sub">{t.payoutFirst}</p>}
          <fieldset aria-describedby="course-tiers-hint">
            <legend>{t.tiers}</legend>
            <p className="sub" id="course-tiers-hint">
              {offered.length ? t.tiersHint : t.noTiers}
            </p>
            {offered.map((tier) => (
              <label className="check" key={tier.id}>
                <input
                  type="checkbox"
                  checked={tiers.includes(tier.id)}
                  onChange={({ target }) =>
                    change(setTiers)(
                      target.checked ? [...tiers, tier.id] : tiers.filter((id) => id !== tier.id),
                    )
                  }
                />
                <span>
                  {tier.name}
                  {tier.status === 'draft' && <small>{area.isDraft}</small>}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="sub">{t.bundleHint}</p>
        </>
      }
      footer={
        <>
          {course && (
            <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
              {t.delete}
            </button>
          )}
          <p className="err" role="alert">
            {!asking && error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null || picture.busy}>
            {course ? area.save : t.create}
          </button>
        </>
      }
    >
      <NameField label={t.name} value={name} error={errors.name} onChange={change(setName)} />
      <div className="field">
        <label htmlFor="course-text">{t.description}</label>
        <textarea
          id="course-text"
          rows={6}
          maxLength={COURSE_TEXT_MAX}
          value={description}
          onChange={({ target }) => change(setDescription)(target.value)}
        />
      </div>
      <Cover value={cover} picture={picture} onChange={change(setCover)} />
      <label className="check">
        <input
          type="checkbox"
          checked={certificate}
          onChange={({ target }) => change(setCertificate)(target.checked)}
        />
        <span>
          {t.certificate}
          <small>{t.certificateText}</small>
        </span>
      </label>
      {asking && course && (
        <Confirm
          title={t.deleteTitle(course.name)}
          text={error || t.deleteText}
          action={t.delete}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={remove}
        />
      )}
    </Sheet>
  );
}
