'use client';
import { SEO_TEXT_MAX, SEO_TITLE_MAX } from '@aera/core/page';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { hostOf, mediaPath } from '@/lib/images';
import type { SitePage } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { useAutosave } from '../use-autosave';
import { PicturePicker } from './picture-picker';
import { Saving } from './saving';
import { Shell } from './shell';

/** Wie die Seite in Suchergebnissen und beim Teilen erscheint (S-6). */
export function Search() {
  const messages = useMessages();
  const t = messages.studio.searchPage;
  const { data } = useArea();
  const { creator, page } = data;
  const id = useId();
  const [title, setTitle] = useState(page.seo_title ?? '');
  const [text, setText] = useState(page.seo_description ?? '');
  const [image, setImage] = useState(page.og_image);
  const { status, later } = useAutosave<{ seo_title: string; seo_description: string }>((body) =>
    api('PATCH', '/pages/home', body),
  );
  const change = (next: { title: string; text: string }) => {
    setTitle(next.title);
    setText(next.text);
    later({ seo_title: next.title, seo_description: next.text });
  };
  const shown = { title: title.trim() || creator.name, text: text.trim() || creator.bio || '' };
  const picture = image ?? creator.cover;
  const left = (value: string, max: number) => t.left(max - value.length);

  return (
    <Shell view="seo" actions={<Saving status={status} />}>
      <div className="design">
        <div className="design-form">
          <section className="panel" aria-labelledby={`${id}-texts`}>
            <header>
              <h2 id={`${id}-texts`}>{t.texts}</h2>
              <p className="sub">{t.textsHint}</p>
            </header>
            <div className="inner">
              <div className="field">
                <label htmlFor={`${id}-title`}>{t.title}</label>
                <input
                  id={`${id}-title`}
                  value={title}
                  maxLength={SEO_TITLE_MAX}
                  placeholder={creator.name}
                  aria-describedby={`${id}-title-left`}
                  onChange={({ target }) => change({ title: target.value, text })}
                />
                <small id={`${id}-title-left`}>{left(title, SEO_TITLE_MAX)}</small>
              </div>
              <div className="field">
                <label htmlFor={`${id}-text`}>{t.text}</label>
                <textarea
                  id={`${id}-text`}
                  rows={3}
                  value={text}
                  maxLength={SEO_TEXT_MAX}
                  placeholder={creator.bio ?? undefined}
                  aria-describedby={`${id}-text-left`}
                  onChange={({ target }) => change({ title, text: target.value })}
                />
                <small id={`${id}-text-left`}>{left(text, SEO_TEXT_MAX)}</small>
              </div>
            </div>
          </section>
          <section className="panel" aria-labelledby={`${id}-image`}>
            <header>
              <h2 id={`${id}-image`}>{t.image}</h2>
              <p className="sub">{t.imageHint}</p>
            </header>
            <div className="inner">
              <PicturePicker
                image={image}
                className="share-thumb"
                texts={{ image: t.image, add: t.imageAdd, change: t.imageChange, remove: t.imageRemove }}
                testId="share-file"
                onChange={async (og_image_media_id) =>
                  setImage((await api<SitePage>('PATCH', '/pages/home', { og_image_media_id })).og_image)
                }
              />
            </div>
          </section>
        </div>
        <section className="design-view" aria-labelledby={`${id}-preview`}>
          <h2 id={`${id}-preview`}>{messages.studio.looks.preview}</h2>
          <div className="panel inner result">
            <small>{t.asResult}</small>
            <span className="sub">{hostOf(creator.url)}</span>
            <strong>{shown.title}</strong>
            <p>{shown.text || t.noText}</p>
          </div>
          <div className="panel share">
            {picture ? (
              <img src={mediaPath(picture.media_id, 'og_image')} alt="" />
            ) : (
              <div
                className="share-card"
                style={{ background: data.theme.accent_color }}
                aria-hidden="true"
              />
            )}
            <div className="inner">
              <small>{t.asShare}</small>
              <strong>{shown.title}</strong>
              {shown.text && <p className="sub">{shown.text}</p>}
            </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}
