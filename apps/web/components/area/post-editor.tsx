'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { fromParagraphs, POST_TEXT_MAX, POST_TITLE_MAX, toParagraphs } from '@aera/core/page';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import type { PostDraft } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { monthlyPrice } from './offers';
import { Sheet } from './sheet';

const IMAGES_MAX = 10;
type Who = 'public' | 'follower' | 'tier';

/** Schneller Weg zu einem Beitrag aus Text und Bildern. Alles Weitere kommt mit dem Editor im Studio. */
export function PostEditor({ id }: { id?: string }) {
  const t = useMessages().area;
  const e = t.editor;
  const { data, close, say, refresh } = useArea();
  const { creator } = data;
  const post = data.posts.find((p) => p.id === id);
  const tiers = data.tiers;
  const live = post?.status === 'published';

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
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; text?: string; tiers?: string }>({});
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
    const missing = {
      ...(publish && !title.trim() && { title: e.postTitleMissing }),
      ...(publish && !text.trim() && !images.length && { text: e.contentMissing }),
      ...(who === 'tier' && !chosen.length && { tiers: e.tierMissing }),
    };
    setErrors(missing);
    if (Object.keys(missing).length) {
      const field = missing.title ? 'post-title' : missing.text ? 'post-text' : 'post-tier';
      document.getElementById(field)?.focus();
      return;
    }
    void run(publish ? 'publish' : 'draft', async () => {
      const { id } = await (saved.current
        ? api<PostDraft>('PATCH', `/posts/${saved.current}`, body())
        : api<PostDraft>('POST', '/posts', body()));
      // Scheitert das Veröffentlichen, legt ein neuer Versuch keinen zweiten Beitrag an.
      saved.current = id;
      if (publish && !live) await api('POST', `/posts/${id}/publish`, {});
      close();
      refresh();
      say(
        live ? e.saved : !publish ? e.draftSaved : creator.status === 'published' ? e.postLive : e.postReady,
      );
    });
  }

  function remove() {
    void run('delete', async () => {
      await api('DELETE', `/posts/${id}`);
      close();
      refresh();
      say(e.postDeleted, () => void api('POST', `/posts/${id}/restore`).then(refresh, () => {}));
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
            {live ? t.save : e.publish}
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
