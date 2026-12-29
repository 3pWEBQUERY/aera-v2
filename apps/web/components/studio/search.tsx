'use client';
import { SEO_TEXT_MAX, SEO_TITLE_MAX } from '@aera/core/page';
import { textOn } from '@aera/core/theme';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { autosaveApi } from '@/lib/autosave';
import { hostOf, mediaPath } from '@/lib/images';
import { searchPreview } from '@/lib/search-preview';
import type { SitePage } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAreaAutosave } from '../use-autosave';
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
  const { status, later, settle, recovery, adopt } = useAreaAutosave<{
    seo_title: string;
    seo_description: string;
  }>(data, 'seo:' + page.id, {
    version: page.updated_at,
    send: async ({ seo_title, seo_description }, updated_at) =>
      (
        await autosaveApi<SitePage>(
          'PATCH',
          '/pages/home',
          { seo_title, seo_description, updated_at },
          { 'x-workspace': creator.id },
        )
      ).updated_at,
  });
  const change = (next: { title: string; text: string }) => {
    setTitle(next.title);
    setText(next.text);
    later({ seo_title: next.title, seo_description: next.text });
  };
  const shown = searchPreview(creator, { ...page, seo_title: title, seo_description: text });
  const hasName = [creator.name, creator.handle].some((name) =>
    shown.title.toLowerCase().includes(name.toLowerCase()),
  );
  const published = creator.status === 'published';
  const picture = image ?? creator.cover;
  const left = (value: string, max: number) => t.left(max - value.length);

  return (
    <Shell
      view="seo"
      actions={
        <>
          <Saving status={status} />
          {recovery}
        </>
      }
    >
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
                  placeholder={shown.fallback}
                  aria-describedby={`${id}-text-left`}
                  onChange={({ target }) => change({ title, text: target.value })}
                />
                <small id={`${id}-text-left`}>{left(text, SEO_TEXT_MAX)}</small>
              </div>
            </div>
          </section>
          <section className="panel" aria-labelledby={`${id}-visibility`}>
            <header>
              <h2 id={`${id}-visibility`}>{t.visibility}</h2>
              <p className="sub">{t.aiHint}</p>
            </header>
            <div className="inner">
              <div className="search-status">
                <strong>{messages.studio.pageStatus[creator.status]}</strong>
                {published ? (
                  <a href={creator.url} rel="noreferrer" target="_blank">
                    {hostOf(creator.url)} <Icon name="external" size={15} />
                  </a>
                ) : (
                  <span className="sub">{t.offline}</span>
                )}
              </div>
              <ul className="search-checks">
                <li>
                  <Icon name={hasName ? 'ok' : 'info'} size={18} />
                  {hasName ? t.named : t.addName}
                </li>
                <li>
                  <Icon name={shown.fallback ? 'ok' : 'info'} size={18} />
                  {shown.fallback ? t.publicText : t.addText}
                </li>
                <li>
                  <Icon name={picture ? 'ok' : 'info'} size={18} />
                  {picture ? t.withPicture : t.autoPicture}
                </li>
              </ul>
              <div className="actions start">
                {published && (
                  <a
                    className="btn small"
                    href={creator.url + '/sitemap.xml'}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Sitemap <Icon name="external" size={15} />
                  </a>
                )}
                <Link className="btn small" href="/studio/sprachen">
                  {messages.studio.languages}
                </Link>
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
                onChange={async (og_image_media_id) => {
                  await settle();
                  const saved = await api<SitePage>('PATCH', '/pages/home', { og_image_media_id });
                  adopt(saved.updated_at);
                  setImage(saved.og_image);
                }}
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
            <p>{shown.description || t.noText}</p>
          </div>
          <div className="panel share">
            {picture ? (
              <img src={mediaPath(picture.media_id, 'og_image')} alt="" />
            ) : (
              <div
                className="share-card"
                style={{ background: data.theme.accent_color, color: textOn(data.theme.accent_color) }}
                aria-hidden="true"
              >
                <span>{creator.name}</span>
                <span>{hostOf(creator.url)}</span>
              </div>
            )}
            <div className="inner">
              <small>{t.asShare}</small>
              <strong>{shown.title}</strong>
              {shown.description && <p className="sub">{shown.description}</p>}
            </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}
