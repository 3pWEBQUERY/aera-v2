'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { parseChapters } from '@aera/core/video';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import {
  LOCK_MESSAGE_MAX,
  opensLater,
  POST_TEXT_MAX,
  POST_TITLE_MAX,
  TAG_MAX,
  TAGS_MAX,
} from '@aera/core/page';
import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { linkAddress } from '@/lib/files';
import { previewOf, toBlocks, toParts, type Role } from '@/lib/post-content';
import { postTime } from '@/lib/post-time';
import { salesFields, type SalesForm } from '@/lib/sales';
import { withoutDates } from '@/lib/sales-rules';
import type { Poll, PostDraft, Price, SalesSettings } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { SitePost } from '../site';
import { PostExtras, type Extras } from './post-extras';
import { GlassFields } from './glass';
import {
  focusField,
  SALES_FIELDS,
  SalesFields,
  useSales,
  VisibilityField,
  type SalesErrors,
} from './sales-fields';
import { Sheet } from './sheet';
import { TagField, withTags } from './tag-field';
import { TemplateDialog } from './template-dialog';
import { chapterLines } from './video-details';

/** Der Editor ist gross und kommt erst, wenn jemand schreibt. */
const PostText = dynamic(() => import('./post-text').then((module) => module.PostText), {
  loading: () => <div className="write-text" />,
});
const IMAGES_MAX = 10;
interface Errors extends SalesErrors {
  title?: string;
  text?: string;
  video?: string;
  chapters?: { id: string; text: string };
  link?: string;
  poll?: string;
  closes?: string;
  time?: string;
  tags?: string;
}
/** Reihenfolge der Felder im Editor: Der Fokus springt auf das erste mit einem Fehler. */
const FIELDS: [keyof Errors, string][] = [
  ['title', 'post-title'],
  ['text', 'post-text'],
  ['video', 'post-add-video'],
  ['chapters', ''],
  ['link', 'post-link'],
  ['poll', 'post-question'],
  ['closes', 'post-closes'],
  ...SALES_FIELDS,
  ['time', 'post-day'],
  ['tags', 'post-tags'],
];

/** Für alle ist nichts gesperrt. Wird der Beitrag geschlossen, beginnt jedes Bild und jede Datei gesperrt. */
const startsLocked = (post: PostDraft, media: PostDraft['media'][number]) =>
  media.is_locked || post.access.some((rule) => rule.kind === 'public');

/** Beitrag aus Text, Bildern, Audio, Dateien, Link und Umfrage, sofort oder zu einem Zeitpunkt. `day` belegt den Zeitpunkt vor. */
export function PostEditor({
  post,
  day,
  initialText,
}: {
  post?: PostDraft;
  day?: string;
  initialText?: string;
}) {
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
  const published = Boolean(post?.published_at);

  const [title, setTitle] = useState(post?.title ?? '');
  const [parts, setParts] = useState(() =>
    toParts(
      post?.blocks ??
        (initialText
          ? initialText.split(/\n+/).map((text) => ({ kind: 'paragraph' as const, content: { text } }))
          : []),
    ),
  );
  const [images, setImages] = useState(
    () =>
      post?.media
        .filter((m) => m.media.kind === 'image')
        .map((m) => ({ id: m.media.id, locked: startsLocked(post, m) })) ?? [],
  );
  const [extras, setExtras] = useState<Extras>(() => ({
    files:
      post?.media.flatMap((m) => {
        const { id, kind, status, file_name, size_bytes, duration_ms } = m.media;
        return kind !== 'image'
          ? [
              {
                id,
                kind,
                status,
                file_name,
                size_bytes,
                duration_ms,
                title: m.title ?? file_name,
                cover_media_id: m.cover_media_id,
                locked: startsLocked(post, m),
                details:
                  kind === 'video'
                    ? {
                        chapters: chapterLines(m.media.chapters),
                        preview_seconds: m.media.preview_seconds ?? null,
                        captions: m.media.captions ?? [],
                      }
                    : undefined,
              },
            ]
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
  const [sale, setSale] = useState<SalesForm>(() =>
    salesFields(
      post ?? creator.post_defaults,
      tiers.map((tier) => tier.id),
      creator.default_currency,
      user.time_zone,
    ),
  );
  const { visibility } = sale;
  const { access, closed, price, rules, errors: salesErrors } = useSales(sale, post?.published_at);
  /** Ein Beitrag, den man erst kaufen muss, hat beim Erscheinen noch keine Leser. */
  const emailable = access.some((rule) => rule.kind !== 'purchase');
  const [glass, setGlass] = useState(post?.preview_settings ?? creator.preview_defaults);
  const [saving, setSaving] = useState(false);
  const [tags, setTags] = useState(post?.tags ?? []);
  const [typedTag, setTypedTag] = useState('');
  const [inside, setInside] = useState(post?.collection_ids ?? []);
  const [message, setMessage] = useState(post?.lock_message ?? '');
  /** Wessen Ansicht der Editor zeigt; null beim Schreiben. */
  const [role, setRole] = useState<'visitor' | 'follower' | string | null>(null);
  const [later, setLater] = useState(scheduled || day !== undefined);
  const [plan, setPlan] = useState(() =>
    post?.publish_at
      ? toLocal(post.publish_at, user.time_zone)
      : { day: day ?? addDays(toLocal(new Date(), user.time_zone).day, 1), time: '18:00' },
  );
  const [email, setEmail] = useState(post?.send_as_email ?? false);
  const [comments, setComments] = useState(post?.comments_enabled ?? true);
  const [dirty, setDirty] = useState(!!initialText);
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

  /** Preise in weiteren Währungen bleiben, wie sie sind. */
  const prices: Price[] = price.length
    ? [
        ...price,
        ...(post?.prices ?? [])
          .filter((p) => p.currency !== creator.default_currency)
          .map(({ currency, model, amount_minor, suggested_minor, billing_interval }) => ({
            currency,
            model,
            amount_minor,
            suggested_minor,
            billing_interval,
          })),
      ]
    : [];
  const sales: SalesSettings = {
    access: access.filter((rule) => !opensLater(rule)),
    prices,
    locked_visibility: visibility,
    sales_rules: withoutDates(rules),
  };
  /** Eine Vorlage ohne gültigen Preis oder ohne Stufe hülfe später nicht. */
  function keep() {
    const wrong = salesErrors(true);
    setErrors(wrong);
    const first = SALES_FIELDS.find(([key]) => wrong[key]);
    if (first) focusField(first[1]);
    else setSaving(true);
  }
  const has = (kind: string) => files.some((file) => file.kind === kind);
  const type = poll
    ? 'poll'
    : has('video')
      ? 'video'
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
  const tagList = withTags(tags, typedTag);
  const body = () => ({
    tags: tagList,
    collection_ids: inside,
    type,
    title: title.trim(),
    blocks: toBlocks(parts),
    media: [
      ...images.map(({ id, locked }) => ({ media_id: id, is_locked: closed && locked })),
      ...files.map(({ id, locked, title, file_name, cover_media_id }) => ({
        media_id: id,
        title: title.trim() === file_name ? null : title.trim() || null,
        cover_media_id,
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
    prices,
    sales_rules: rules,
    locked_visibility: visibility,
    lock_message: message.trim() || null,
    comments_enabled: comments,
    ...(!published && { send_as_email: emailable && email }),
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
            prices,
            rules,
            visibility,
            message: message.trim(),
            glass,
          },
          as,
          creator,
          tiers,
          locale,
        );

  function submit(publish: boolean) {
    if (busy) return;
    const time = publish && !live && later;
    const at = plan.day && plan.time ? fromLocal(plan.day, plan.time, user.time_zone) : null;
    const written = parts.some((part) => part.length);
    const length = parts.flat().reduce((sum, block) => sum + block.content.text.length, 0);
    const wrong = files.find((file) => !parseChapters(file.details?.chapters ?? '', file.duration_ms));
    // Link und Umfrage sind immer ganz gesperrt.
    const locked =
      link !== null ||
      poll !== null ||
      [...images, ...files].some((item) => item.locked) ||
      parts.some((part, i) => part.length > 0 && (parts.length === 1 || i % 2));
    const missing: Errors = {
      ...(publish && !title.trim() && { title: e.postTitleMissing }),
      ...(publish && closed && !locked && { text: e.nothingLocked }),
      ...(publish &&
        !written &&
        !images.length &&
        !files.length &&
        link === null &&
        !poll && { text: e.contentMissing }),
      ...(publish && files.some((file) => file.status === 'failed') && { video: e.convertFailed }),
      ...(wrong && { chapters: { id: wrong.id, text: e.chaptersInvalid } }),
      ...(length > POST_TEXT_MAX && { text: e.textLong(POST_TEXT_MAX) }),
      ...(link !== null && !address && { link: e.linkInvalid }),
      ...(poll &&
        (!poll.question.trim() || new Set(answers).size < 2 || new Set(answers).size < answers.length) && {
          poll: e.pollMissing,
        }),
      ...(closesAt &&
        closesAt !== post?.poll?.closes_at &&
        new Date(closesAt) <= ((time && at) || new Date()) && { closes: e.closesPast }),
      ...salesErrors(publish),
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
      setTimeout(() => {
        focusField(first[0] === 'chapters' ? `video-chapters-${wrong!.id}` : first[1]);
      });
      return;
    }
    void run(publish ? 'publish' : 'draft', async () => {
      // Zuerst zurück zum Entwurf: Ein geplanter Beitrag darf nicht unvollständig sein.
      if (!publish && scheduled) await api('POST', `/posts/${post.id}/unschedule`);
      let waiting = false;
      for (const { id, duration_ms, details } of files)
        if (details?.edited)
          await api('PATCH', `/media/${id}`, {
            chapters: parseChapters(details.chapters, duration_ms),
            preview_seconds: details.preview_seconds,
          });
      const { id } = await (saved.current
        ? api<PostDraft>('PATCH', `/posts/${saved.current}`, body())
        : api<PostDraft>('POST', '/posts', body()));
      // Scheitert das Veröffentlichen, legt ein neuer Versuch keinen zweiten Beitrag an.
      saved.current = id;
      if (publish && !live) {
        try {
          const { status } = await api<PostDraft>(
            'POST',
            `/posts/${id}/publish`,
            time ? { publish_at: at!.toISOString() } : {},
          );
          waiting = status === 'scheduled' && !time;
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
              : waiting
                ? e.postAfterVideo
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
          <SalesFields value={sale} onChange={change(setSale)} errors={errors} live={live} />
          {closed && (
            <fieldset>
              <legend>{e.others}</legend>
              <VisibilityField value={sale} onChange={change(setSale)} />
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
          {saving && <TemplateDialog sales={sales} onClose={() => setSaving(false)} />}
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
          {!published && emailable && (
            <label className="check">
              <input
                type="checkbox"
                checked={email}
                onChange={({ target }) => change(setEmail)(target.checked)}
              />
              <span>
                <strong>{e.email}</strong>
                <small>{e.emailText}</small>
              </span>
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={comments}
              onChange={({ target }) => change(setComments)(target.checked)}
            />
            <span>
              <strong>{e.comments}</strong>
              <small>{e.commentsText}</small>
            </span>
          </label>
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
          <TagField
            id="post-tags"
            tags={tags}
            typed={typedTag}
            known={data.tags}
            error={errors.tags}
            onChange={(next, typed) => {
              setTags(next);
              setTypedTag(typed);
              setDirty(true);
              setErrors({});
            }}
          />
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
          {post?.guest_name && <p className="sub">{messages.guests.editorHint(post.guest_name)}</p>}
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
            live={live}
            onCaptions={(id, captions) =>
              setExtras((old) => ({
                ...old,
                files: old.files.map((file) =>
                  file.id === id && file.details ? { ...file, details: { ...file.details, captions } } : file,
                ),
              }))
            }
            onConverted={(id, part) => {
              setExtras((old) => ({
                ...old,
                files: old.files.map((file) => (file.id === id ? { ...file, ...part } : file)),
              }));
              if (part.status === 'ready') say(e.videoReady);
            }}
            onEdit={(id, part) => {
              setExtras((old) => ({
                ...old,
                files: old.files.map((file) => (file.id === id ? { ...file, ...part } : file)),
              }));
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
              creator: {
                ...creator,
                following: role !== 'visitor',
                email_opt_in: false,
                membership_tier_id: null,
              },
              theme: data.theme,
              show_platform_badge: false,
              podcast_enabled: creator.podcast_enabled,
              locale,
              locales: [locale],
            }}
            post={view}
            t={messages}
            locale={locale}
            links={{
              home: '#',
              post: () => '#',
              product: () => '#',
              bundle: () => '#',
              course: () => '#',
              learn: () => '#',
              delivery: () => '#',
              follow: null,
              message: null,
              request: null,
              call: null,
              group: null,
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
