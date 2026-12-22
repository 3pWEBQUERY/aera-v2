'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { fromParagraphs, POST_TEXT_MAX, POST_TITLE_MAX, toParagraphs } from '@aera/core/page';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { PostDraft } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { monthlyPrice } from './offers';
import { Sheet } from './sheet';

const IMAGES_MAX = 10;
type Who = 'public' | 'follower' | 'tier';

/** Beitrag aus Text und Bildern, sofort oder zu einem Zeitpunkt. `day` belegt den Zeitpunkt vor. */
export function PostEditor({ post, day }: { post?: PostDraft; day?: string }) {
  const t = useMessages().area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const { creator, user } = data;
  const locale = useLocale();
  const tiers = data.tiers;
  /** Ist der Beitrag erschienen, sichert der Editor nur noch Änderungen. */
  const live = post?.status === 'published' || post?.status === 'archived';
  const scheduled = post?.status === 'scheduled';

  const [title, setTitle] = useState(post?.title ?? '');
  const [text, setText] = useState(fromParagraphs(post?.blocks.map((b) => b.content.text ?? '') ?? []));
  const [images, setImages] = useState(post?.media.map((m) => m.media.id) ?? []);
  const [who, setWho] = useState<Who>(() => {
    const kinds = post?.access.map((a) => a.kind) ?? ['public'];
    return kinds.includes('public') ? 'public' : kinds.includes('follower') ? 'follower' : 'tier';
  });
  const [chosen, setChosen] = useState(() => {
    const own = post?.access.flatMap((a) => a.tier_id ?? []) ?? [];
    return own.length ? own : tiers.map((tier) => tier.id);
  });
  const [later, setLater] = useState(scheduled || day !== undefined);
  const [plan, setPlan] = useState(() =>
    post?.publish_at
      ? toLocal(post.publish_at, user.time_zone)
      : { day: day ?? addDays(toLocal(new Date(), user.time_zone).day, 1), time: '18:00' },
  );
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; text?: string; tiers?: string; time?: string }>({});
  const { run, pending, error } = useAction();
  const picture = useUpload('content');
  const input = useRef<HTMLInputElement>(null);
  const saved = useRef(post?.id);
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setErrors({});
    };

  const body = () => ({
    type: images.length ? 'image' : 'text',
    title: title.trim(),
    blocks: toParagraphs(text).map((paragraph) => ({ kind: 'paragraph', content: { text: paragraph } })),
    media: images.map((media_id) => ({ media_id, is_locked: who !== 'public' })),
    access: who === 'tier' ? chosen.map((tier_id) => ({ kind: 'tier', tier_id })) : [{ kind: who }],
  });

  function submit(publish: boolean) {
    if (picture.busy) return;
    const time = publish && !live && later;
    const at = plan.day && plan.time ? fromLocal(plan.day, plan.time, user.time_zone) : null;
    const missing = {
      ...(publish && !title.trim() && { title: e.postTitleMissing }),
      ...(publish && !text.trim() && !images.length && { text: e.contentMissing }),
      ...(who === 'tier' && !chosen.length && { tiers: e.tierMissing }),
      ...(time && !at && { time: e.timeMissing }),
      ...(time && at && at.getTime() <= Date.now() && { time: e.timePast }),
    };
    setErrors(missing);
    if (Object.keys(missing).length) {
      const field = missing.title
        ? 'post-title'
        : missing.text
          ? 'post-text'
          : missing.tiers
            ? 'post-tier'
            : 'post-day';
      document.getElementById(field)?.focus();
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
          <fieldset>
            <legend>{e.who}</legend>
            <div className="radios">
              {(['public', 'follower', ...(tiers.length ? (['tier'] as const) : [])] as Who[]).map((kind) => (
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
              {images.map((image, i) => (
                <span key={image}>
                  <img src={mediaPath(image, 'thumbnail')} alt={e.image(i + 1)} />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={e.removeImage(i + 1)}
                    onClick={() => {
                      change(setImages)(images.filter((x) => x !== image));
                      document.getElementById('post-add-image')?.focus();
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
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
                setImages((old) => [...old, image]);
                setDirty(true);
                setErrors({});
              }}
            />
          </fieldset>
          <p className="sub">{e.later}</p>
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
              aria-disabled={pending !== null || picture.busy}
              onClick={() => submit(false)}
            >
              {e.saveDraft}
            </button>
          )}
          <button className="btn primary" aria-disabled={pending !== null || picture.busy}>
            {live ? t.save : later ? e.schedule : e.publish}
          </button>
        </>
      }
    >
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
      <div className="field write-text">
        <p className="err" id="post-text-error">
          {errors.text}
        </p>
        <textarea
          id="post-text"
          aria-label={e.text}
          placeholder={e.textHint}
          maxLength={POST_TEXT_MAX}
          value={text}
          onChange={({ target }) => change(setText)(target.value)}
          aria-invalid={Boolean(errors.text)}
          aria-describedby="post-text-error"
        />
      </div>
    </Sheet>
  );
}
