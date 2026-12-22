'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { LOCK_MESSAGE_MAX, POST_TITLE_MAX, TAG_MAX, TAGS_MAX } from '@aera/core/page';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { formatPrice, parsePrice } from '@/lib/money';
import { linkAddress } from '@/lib/files';
import { previewOf, toBlocks, toParts, type Role } from '@/lib/post-content';
import { postTime } from '@/lib/post-time';
import { salesFields, type Who } from '@/lib/sales';
import type { Poll, PostDraft, Price, PricingTemplate, SalesSettings } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { SitePost } from '../site';
import { inRange, PriceField } from './offer-editors';
import { monthlyPrice } from './offers';
import { PostExtras, type Extras } from './post-extras';
import { PostText } from './post-text';
import { GlassFields } from './glass';
import { Sheet } from './sheet';
import { TemplateDialog } from './template-dialog';

const IMAGES_MAX = 10;
const VISIBILITY = ['blurred', 'title_only', 'hidden'] as const;
interface Errors {
  title?: string;
  text?: string;
  link?: string;
  poll?: string;
  closes?: string;
  tiers?: string;
  price?: string;
  suggested?: string;
  time?: string;
  tags?: string;
}
/** Reihenfolge der Felder im Editor: Der Fokus springt auf das erste mit einem Fehler. */
const FIELDS: [keyof Errors, string][] = [
  ['title', 'post-title'],
  ['text', 'post-text'],
  ['link', 'post-link'],
  ['poll', 'post-question'],
  ['closes', 'post-closes'],
  ['tiers', 'post-tier'],
  ['price', 'post-price'],
  ['suggested', 'post-suggested'],
  ['time', 'post-day'],
  ['tags', 'post-tags'],
];

/** Für alle ist nichts gesperrt. Wird der Beitrag geschlossen, beginnt jedes Bild und jede Datei gesperrt. */
const startsLocked = (post: PostDraft, media: PostDraft['media'][number]) =>
  media.is_locked || post.access.some((rule) => rule.kind === 'public');

/** Beitrag aus Text, Bildern, Audio, Dateien, Link und Umfrage, sofort oder zu einem Zeitpunkt. `day` belegt den Zeitpunkt vor. */
export function PostEditor({ post, day }: { post?: PostDraft; day?: string }) {
  const messages = useMessages();
  const t = messages.area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const { creator, user } = data;
  const locale = useLocale();
  const tiers = data.tiers;
  /** Ist der Beitrag erschienen, sichert der Editor nur noch Änderungen. */
  const live = post?.status === 'published' || post?.status === 'archived';
  const scheduled = post?.status === 'scheduled';

  const [title, setTitle] = useState(post?.title ?? '');
  const [parts, setParts] = useState(() => toParts(post?.blocks ?? []));
  const [images, setImages] = useState(
    () =>
      post?.media
        .filter((m) => m.media.kind === 'image')
        .map((m) => ({ id: m.media.id, locked: startsLocked(post, m) })) ?? [],
  );
  const [extras, setExtras] = useState<Extras>(() => ({
    files:
      post?.media.flatMap((m) => {
        const { id, kind, file_name, size_bytes, duration_ms } = m.media;
        return kind === 'audio' || kind === 'file'
          ? [{ id, kind, file_name, size_bytes, duration_ms, locked: startsLocked(post, m) }]
          : [];
      }) ?? [],
    link: post?.link_url ?? null,
    poll: post?.poll
      ? {
          question: post.poll.question,
          options: post.poll.options.map((option) => option.label),
          multiple: post.poll.multiple_choice,
          closes: post.poll.closes_at ? toLocal(post.poll.closes_at, user.time_zone).day : '',
        }
      : null,
  }));
  const { files, link, poll } = extras;
  const [showDetails, setShowDetails] = useState(
    () => !post?.media.some((m) => m.media.kind === 'file' && !m.show_file_details),
  );
  const [start] = useState(() =>
    salesFields(
      post ?? creator.post_defaults,
      tiers.map((tier) => tier.id),
      creator.default_currency,
    ),
  );
  const [who, setWho] = useState<Who>(start.who);
  const [chosen, setChosen] = useState(start.chosen);
  const [single, setSingle] = useState(start.single);
  const [free, setFree] = useState(start.free);
  const [price, setPrice] = useState(start.price);
  const [suggested, setSuggested] = useState(start.suggested);
  const [glass, setGlass] = useState(post?.preview_settings ?? creator.preview_defaults);
  const [saving, setSaving] = useState(false);
  const [tags, setTags] = useState(post?.tags.join(', ') ?? '');
  const [inside, setInside] = useState(post?.collection_ids ?? []);
  const [visibility, setVisibility] = useState<PostDraft['locked_visibility']>(start.visibility);
  const [message, setMessage] = useState(post?.lock_message ?? '');
  /** Wessen Ansicht der Editor zeigt; null beim Schreiben. */
  const [role, setRole] = useState<'visitor' | 'follower' | string | null>(null);
  const [later, setLater] = useState(scheduled || day !== undefined);
  const [plan, setPlan] = useState(() =>
    post?.publish_at
      ? toLocal(post.publish_at, user.time_zone)
      : { day: day ?? addDays(toLocal(new Date(), user.time_zone).day, 1), time: '18:00' },
  );
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const { run, pending, error } = useAction();
  const picture = useUpload('content');
  const attachment = useUpload('content');
  const busy = picture.busy || attachment.busy;
  const input = useRef<HTMLInputElement>(null);
  const saved = useRef(post?.id);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
    };

  const closed = who !== 'public';
  const sold = who === 'purchase' || (who === 'tier' && single);
  const access = [
    ...(who === 'tier' ? chosen.map((tier_id) => ({ kind: 'tier', tier_id })) : [{ kind: who }]),
    ...(who === 'tier' && single ? [{ kind: 'purchase' }] : []),
  ];
  /** Der Preis in der Währung des Creators. Preise in weiteren Währungen bleiben, wie sie sind. */
  const prices = (): Price[] => {
    const amount = parsePrice(price);
    if (!sold || !inRange(amount)) return [];
    const proposal = free ? parsePrice(suggested) : null;
    return [
      {
        currency: creator.default_currency,
        model: free ? 'pay_what_you_want' : 'fixed',
        amount_minor: amount,
        suggested_minor: proposal,
        billing_interval: 'once',
      },
      ...(post?.prices ?? [])
        .filter((p) => p.currency !== creator.default_currency)
        .map(({ currency, model, amount_minor, suggested_minor, billing_interval }) => ({
          currency,
          model,
          amount_minor,
          suggested_minor,
          billing_interval,
        })),
    ];
  };
  const sales = (): SalesSettings => ({ access, prices: prices(), locked_visibility: visibility });
  function apply(template: PricingTemplate) {
    const next = salesFields(
      template,
      tiers.map((tier) => tier.id),
      creator.default_currency,
    );
    setWho(next.who);
    setChosen(next.chosen);
    setSingle(next.single);
    setFree(next.free);
    setPrice(next.price);
    setSuggested(next.suggested);
    if (template.locked_visibility) setVisibility(template.locked_visibility);
    setDirty(true);
    setErrors({});
    say(t.template.applied(template.name));
  }
  /** Eine Vorlage ohne gültigen Preis oder ohne Stufe hülfe später nicht. */
  function keep() {
    const wrong: Errors = {
      ...(who === 'tier' && !chosen.length && { tiers: e.tierMissing }),
      ...(sold && !prices().length && { price: messages.onboarding.priceInvalid }),
    };
    setErrors(wrong);
    if (wrong.tiers) document.getElementById('post-tier')?.focus();
    else if (wrong.price) document.getElementById('post-price')?.focus();
    else setSaving(true);
  }
  const has = (kind: string) => files.some((file) => file.kind === kind);
  const type = poll
    ? 'poll'
    : has('audio')
      ? 'audio'
      : link !== null
        ? 'link'
        : has('file')
          ? 'file'
          : images.length
            ? 'image'
            : 'text';
  const address = link === null ? null : linkAddress(link);
  /** Die Umfrage endet mit dem gewählten Tag. */
  const closesAt = poll?.closes ? fromLocal(poll.closes, '23:59', user.time_zone).toISOString() : null;
  const answers = poll?.options.map((option) => option.trim()).filter(Boolean) ?? [];
  const tagList = tags
    .split(',')
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter((tag, i, all) => tag && all.findIndex((x) => x.toLowerCase() === tag.toLowerCase()) === i);
  const suggestions = data.tags
    .filter((tag) => !tagList.some((x) => x.toLowerCase() === tag.toLowerCase()))
    .slice(0, 6);
  const body = () => ({
    tags: tagList,
    collection_ids: inside,
    type,
    title: title.trim(),
    blocks: toBlocks(parts),
    media: [
      ...images.map(({ id, locked }) => ({ media_id: id, is_locked: closed && locked })),
      ...files.map(({ id, locked }) => ({
        media_id: id,
        is_locked: closed && locked,
        show_file_details: showDetails,
      })),
    ],
    link_url: address,
    poll: poll && {
      question: poll.question.trim(),
      options: answers,
      multiple_choice: poll.multiple,
      closes_at: closesAt,
    },
    access,
    prices: prices(),
    locked_visibility: visibility,
    lock_message: message.trim() || null,
    // Gleich wie auf der Seite: Dann folgt der Beitrag auch späteren Änderungen dort.
    preview_settings: JSON.stringify(glass) === JSON.stringify(creator.preview_defaults) ? null : glass,
  });

  const roles: [string | null, string][] = [
    [null, e.write],
    ['visitor', t.fan.visitor],
    ['follower', t.fan.follower],
    ...tiers
      .filter((tier) => tier.status === 'published')
      .map((tier): [string, string] => [tier.id, tier.name]),
  ];
  const as: Role = role === 'follower' || role === 'visitor' ? role : { tier: role ?? '' };
  const view =
    role === null
      ? null
      : previewOf(
          {
            type,
            title: title.trim() || t.untitled,
            tags: tagList,
            parts,
            images,
            files,
            showDetails,
            link: address,
            poll: poll && {
              question: poll.question.trim() || e.question,
              multiple_choice: poll.multiple,
              closes_at: closesAt,
              options: answers.map((label, i): Poll['options'][number] => ({
                id: String(i),
                label,
                votes: null,
              })),
              my_option_ids: [],
            },
            access,
            prices: prices(),
            visibility,
            message: message.trim(),
            glass,
          },
          as,
          creator,
          tiers,
        );

  function submit(publish: boolean) {
    if (busy) return;
    const time = publish && !live && later;
    const at = plan.day && plan.time ? fromLocal(plan.day, plan.time, user.time_zone) : null;
    const written = parts.some((part) => part.trim());
    // Link und Umfrage sind immer ganz gesperrt.
    const locked =
      link !== null ||
      poll !== null ||
      [...images, ...files].some((item) => item.locked) ||
      parts.some((part, i) => part.trim() && (parts.length === 1 || i % 2));
    const amount = parsePrice(price);
    const proposal = parsePrice(suggested);
    const missing: Errors = {
      ...(publish && !title.trim() && { title: e.postTitleMissing }),
      ...(publish && closed && !locked && { text: e.nothingLocked }),
      ...(publish &&
        !written &&
        !images.length &&
        !files.length &&
        link === null &&
        !poll && { text: e.contentMissing }),
      ...(link !== null && !address && { link: e.linkInvalid }),
      ...(poll &&
        (!poll.question.trim() || new Set(answers).size < 2 || new Set(answers).size < answers.length) && {
          poll: e.pollMissing,
        }),
      ...(closesAt &&
        closesAt !== post?.poll?.closes_at &&
        new Date(closesAt) <= ((time && at) || new Date()) && { closes: e.closesPast }),
      ...(who === 'tier' && !chosen.length && { tiers: e.tierMissing }),
      ...(sold &&
        (publish || price.trim()) &&
        !inRange(amount) && { price: messages.onboarding.priceInvalid }),
      ...(sold &&
        free &&
        suggested.trim() &&
        (!inRange(proposal) || proposal < (amount ?? 0)) && { suggested: e.suggestedInvalid }),
      ...((tagList.length > TAGS_MAX || tagList.some((tag) => tag.length > TAG_MAX)) && {
        tags: e.tagsInvalid(TAGS_MAX, TAG_MAX),
      }),
      ...(time && !at && { time: e.timeMissing }),
      ...(time && at && at.getTime() <= Date.now() && { time: e.timePast }),
    };
    setErrors(missing);
    const first = FIELDS.find(([key]) => missing[key]);
    if (first) {
      // Die Felder zum Schreiben stehen erst wieder da, wenn die Ansicht zu ist.
      setRole(null);
      setTimeout(() => document.getElementById(first[1])?.focus());
      return;
    }
    void run(publish ? 'publish' : 'draft', async () => {
      // Zuerst zurück zum Entwurf: Ein geplanter Beitrag darf nicht unvollständig sein.
      if (!publish && scheduled) await api('POST', `/posts/${post.id}/unschedule`);
      const { id } = await (saved.current
        ? api<PostDraft>('PATCH', `/posts/${saved.current}`, body())
        : api<PostDraft>('POST', '/posts', body()));
      // Scheitert das Veröffentlichen, legt ein neuer Versuch keinen zweiten Beitrag an.
      saved.current = id;
      if (publish && !live) {
        try {
          await api('POST', `/posts/${id}/publish`, time ? { publish_at: at!.toISOString() } : {});
        } catch (err) {
          const field = err instanceof ApiError && err.fields.publish_at;
          if (!field) throw err;
          setErrors({ time: field === 'past' ? e.timePast : e.timeFar });
          document.getElementById('post-day')?.focus();
          return;
        }
      }
      close();
      refresh();
      say(
        live
          ? e.saved
          : !publish
            ? e.draftSaved
            : time
              ? e.scheduled(postTime(at!, user.time_zone, locale))
              : creator.status === 'published'
                ? e.postLive
                : e.postReady,
      );
    });
  }

  function remove() {
    void run('delete', async () => {
      await api('DELETE', `/posts/${post!.id}`);
      close();
      refresh();
      say(e.postDeleted, () => void api('POST', `/posts/${post!.id}/restore`).then(refresh, () => {}));
    });
  }

  return (
    <Sheet
      title={post ? e.post : e.newPost}
      dirty={dirty}
      onSubmit={() => submit(true)}
      side={
        <>
          {data.templates.length > 0 && (
            <fieldset>
              <legend>{t.template.apply}</legend>
              <div className="choices">
                {data.templates.map((template) => (
                  <button key={template.id} type="button" onClick={() => apply(template)}>
                    {template.name}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend>{e.who}</legend>
            <div className="radios">
              {(
                ['public', 'follower', ...(tiers.length ? (['tier'] as const) : []), 'purchase'] as Who[]
              ).map((kind) => (
                <label key={kind}>
                  <input
                    type="radio"
                    name="who"
                    checked={who === kind}
                    onChange={() => change(setWho)(kind)}
                  />
                  {e[kind]}
                </label>
              ))}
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
                        change(setChosen)(
                          target.checked ? [...chosen, tier.id] : chosen.filter((x) => x !== tier.id),
                        )
                      }
                    />
                    <span>
                      {tier.name}{' '}
                      {price && (
                        <span className="sub">{formatPrice(price.amount_minor, price.currency)}</span>
                      )}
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
                onChange={({ target }) => change(setSingle)(target.checked)}
              />
              <span>{e.alsoSingle}</span>
            </label>
          )}
          {sold && (
            <fieldset>
              <legend>{e.price}</legend>
              <div className="radios">
                {[false, true].map((value) => (
                  <label key={String(value)}>
                    <input
                      type="radio"
                      name="price-model"
                      checked={free === value}
                      onChange={() => change(setFree)(value)}
                    />
                    {value ? e.freeChoice : e.fixedPrice}
                  </label>
                ))}
              </div>
              <PriceField
                id="post-price"
                label={free ? e.minimum : e.amount}
                currency={creator.default_currency}
                value={price}
                error={errors.price}
                onChange={change(setPrice)}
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
                      value={suggested}
                      onChange={({ target }) => change(setSuggested)(target.value)}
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
          {closed && (
            <fieldset>
              <legend>{e.others}</legend>
              <div className="radios">
                {VISIBILITY.map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="visibility"
                      checked={visibility === value}
                      onChange={() => change(setVisibility)(value)}
                    />
                    {e.visibility[value]}
                  </label>
                ))}
              </div>
              {visibility !== 'hidden' && (
                <div className="field">
                  <label htmlFor="post-message">{e.lockMessage}</label>
                  <input
                    id="post-message"
                    maxLength={LOCK_MESSAGE_MAX}
                    autoComplete="off"
                    placeholder={e.lockMessageHint}
                    value={message}
                    onChange={({ target }) => change(setMessage)(target.value)}
                  />
                </div>
              )}
              {visibility === 'blurred' && <GlassFields value={glass} onChange={change(setGlass)} />}
              {visibility === 'blurred' && files.some((file) => file.kind === 'file' && file.locked) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={showDetails}
                    onChange={({ target }) => change(setShowDetails)(target.checked)}
                  />
                  <span>{e.showDetails}</span>
                </label>
              )}
            </fieldset>
          )}
          {closed && (
            <button type="button" className="btn small self-start" onClick={keep}>
              {t.template.save}
            </button>
          )}
          {saving && <TemplateDialog sales={sales()} onClose={() => setSaving(false)} />}
          {!live && (
            <fieldset>
              <legend>{e.when}</legend>
              <div className="radios">
                {[false, true].map((value) => (
                  <label key={String(value)}>
                    <input
                      type="radio"
                      name="when"
                      checked={later === value}
                      onChange={() => change(setLater)(value)}
                    />
                    {value ? e.planned : e.now}
                  </label>
                ))}
              </div>
              {later && (
                <>
                  <div className="moment">
                    <div className="field">
                      <label htmlFor="post-day">{e.day}</label>
                      <input
                        id="post-day"
                        type="date"
                        value={plan.day}
                        onChange={({ target }) => change(setPlan)({ ...plan, day: target.value })}
                        aria-invalid={Boolean(errors.time)}
                        aria-describedby="post-time-error post-zone"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="post-time">{e.time}</label>
                      <input
                        id="post-time"
                        type="time"
                        value={plan.time}
                        onChange={({ target }) => change(setPlan)({ ...plan, time: target.value })}
                        aria-invalid={Boolean(errors.time)}
                        aria-describedby="post-time-error post-zone"
                      />
                    </div>
                  </div>
                  <p className="err" id="post-time-error">
                    {errors.time}
                  </p>
                  <p className="sub" id="post-zone">
                    {e.zone(user.time_zone)}
                  </p>
                </>
              )}
            </fieldset>
          )}
          <fieldset aria-describedby="post-image-state">
            <legend>{e.images}</legend>
            <div className="thumbs">
              {images.map(({ id, locked }, i) => (
                <span key={id}>
                  <img src={mediaPath(id, 'thumbnail')} alt={e.image(i + 1)} />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={e.removeImage(i + 1)}
                    onClick={() => {
                      change(setImages)(images.filter((x) => x.id !== id));
                      document.getElementById('post-add-image')?.focus();
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
                  {closed && (
                    <button
                      type="button"
                      className="state"
                      aria-label={e.lockImage(i + 1)}
                      aria-pressed={locked}
                      onClick={() =>
                        change(setImages)(images.map((x) => (x.id === id ? { id, locked: !locked } : x)))
                      }
                    >
                      <Icon name={locked ? 'lock' : 'eye'} size={14} />
                      {locked ? e.imageLocked : e.imageFree}
                    </button>
                  )}
                </span>
              ))}
              {images.length < IMAGES_MAX && (
                <button
                  type="button"
                  id="post-add-image"
                  className="add"
                  aria-label={e.addImage}
                  aria-disabled={picture.busy}
                  onClick={() => !picture.busy && input.current?.click()}
                >
                  <Icon name="plus" />
                </button>
              )}
            </div>
            <p id="post-image-state" role="status" className={picture.error ? 'err' : 'sub'}>
              {picture.error || (picture.busy ? t.uploading : '')}
            </p>
            <input
              ref={input}
              type="file"
              hidden
              accept={IMAGE_TYPES.join(',')}
              data-testid="post-file"
              onChange={async ({ target }) => {
                const file = target.files?.[0];
                target.value = '';
                if (!file || !picture.valid(file)) return;
                const image = await picture.upload(file);
                if (!image) return;
                setImages((old) => [...old, { id: image.id, locked: true }]);
                setDirty(true);
                setErrors({});
              }}
            />
          </fieldset>
          <div className="field">
            <label htmlFor="post-tags">{e.tags}</label>
            <input
              id="post-tags"
              autoComplete="off"
              placeholder={e.tagsHint}
              value={tags}
              onChange={({ target }) => change(setTags)(target.value)}
              aria-invalid={Boolean(errors.tags)}
              aria-describedby="post-tags-error"
            />
            <p className="err" id="post-tags-error">
              {errors.tags}
            </p>
            {suggestions.length > 0 && (
              <div className="choices" role="group" aria-label={e.tagsKnown}>
                {suggestions.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      change(setTags)([...tagList, tag].join(', '));
                      document.getElementById('post-tags')?.focus();
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
          </div>
          {data.collections.length > 0 && (
            <fieldset>
              <legend>{e.collections}</legend>
              {data.collections.map((item) => (
                <label className="check" key={item.id}>
                  <input
                    type="checkbox"
                    checked={inside.includes(item.id)}
                    onChange={({ target }) =>
                      change(setInside)(
                        target.checked ? [...inside, item.id] : inside.filter((x) => x !== item.id),
                      )
                    }
                  />
                  <span>{item.title}</span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      }
      footer={
        <>
          {post && (
            <button type="button" className="btn quiet start" onClick={remove}>
              {e.delete}
            </button>
          )}
          <p className="err" role="alert">
            {error}
          </p>
          {!live && creator.status !== 'published' && !error && <p className="sub">{e.visibleLater}</p>}
          {!live && (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null || busy}
              onClick={() => submit(false)}
            >
              {e.saveDraft}
            </button>
          )}
          <button className="btn primary" aria-disabled={pending !== null || busy}>
            {live ? t.save : later ? e.schedule : e.publish}
          </button>
        </>
      }
    >
      <nav className="choices" aria-label={e.viewAs}>
        {roles.map(([key, name]) => (
          <button key={name} type="button" aria-pressed={role === key} onClick={() => setRole(key)}>
            {name}
          </button>
        ))}
      </nav>
      {role === null ? (
        <>
          <div className="field write-title">
            <input
              id="post-title"
              aria-label={e.postTitle}
              placeholder={e.postTitle}
              maxLength={POST_TITLE_MAX}
              autoComplete="off"
              value={title}
              onChange={({ target }) => change(setTitle)(target.value)}
              aria-invalid={Boolean(errors.title)}
              aria-describedby="post-title-error"
            />
            <p className="err" id="post-title-error">
              {errors.title}
            </p>
          </div>
          <PostText parts={parts} closed={closed} error={errors.text} onChange={change(setParts)} />
          <PostExtras
            value={extras}
            closed={closed}
            voted={post?.poll?.options.some((option) => option.votes) ?? false}
            errors={errors}
            upload={attachment}
            onChange={(part) => change(setExtras)({ ...extras, ...part })}
            onFile={(file) => {
              setExtras((old) => ({ ...old, files: [...old.files, file] }));
              setDirty(true);
              setErrors({});
            }}
          />
        </>
      ) : view ? (
        // Links gehören zur Ansicht und führen hier nirgends hin.
        <div
          className="post-preview"
          onClickCapture={(event) => (event.target as Element).closest('a') && event.preventDefault()}
        >
          <SitePost
            page={{
              creator: { ...creator, following: role !== 'visitor', membership_tier_id: null },
              theme: { accent_color: data.color, layout: data.layout },
            }}
            post={view}
            t={messages}
            locale={locale}
            links={{
              home: '#',
              post: () => '#',
              follow: null,
              list: () => '#',
              signIn: () => null,
              older: null,
            }}
            preview
          />
        </div>
      ) : (
        <p className="sub">{e.seesNothing}</p>
      )}
    </Sheet>
  );
}
