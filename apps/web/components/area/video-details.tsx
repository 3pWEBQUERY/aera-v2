'use client';
import { CAPTION_LANGUAGES, CAPTION_MAX_BYTES, PREVIEW_SECONDS, toVtt, type Chapter } from '@aera/core/video';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { duration } from '@/lib/files';
import type { Attachment, VideoDetails as Details } from '@/lib/post-content';
import type { MediaItem } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';

export const chapterLines = (chapters: Chapter[] = []) =>
  chapters.map(({ starts_at_ms, title }) => `${duration(starts_at_ms)} ${title}`).join('\n');
/** Name einer Sprache, in der Sprache `shown`. */
const languageName = (code: string, shown: string) => {
  const name = new Intl.DisplayNames([shown], { type: 'language' }).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(shown) + name.slice(1);
};

/** Kapitel, Untertitel und freier Ausschnitt eines Videos (I-6, M-4). Zugeklappt, weil die meisten nichts davon brauchen. */
export function VideoDetails({
  item,
  details,
  locked,
  error,
  onChange,
  onCaptions,
}: {
  item: Attachment;
  details: Details;
  /** Nur ein gesperrtes Video hat einen freien Ausschnitt. */
  locked: boolean;
  error?: string;
  onChange: (details: Details) => void;
  /** Untertitel gelten sofort, darum eigens gemeldet. */
  onCaptions: (captions: Details['captions']) => void;
}) {
  const t = useMessages().area.editor;
  const locale = useLocale();
  const { run, pending, error: failed, setError } = useAction();
  const [language, setLanguage] = useState<string>(locale);
  const file = useRef<HTMLInputElement>(null);
  const { chapters, preview_seconds, captions } = details;
  const id = (name: string) => `video-${name}-${item.id}`;
  const change = (part: Partial<Details>) => onChange({ ...details, ...part, edited: true });
  const read = async () => onCaptions((await api<MediaItem>('GET', `/media/${item.id}`)).captions ?? []);

  const add = (chosen: File) =>
    run('caption', async () => {
      const vtt = chosen.size <= CAPTION_MAX_BYTES ? toVtt(await chosen.text()) : null;
      const body = new Blob([vtt ?? '']);
      if (!vtt || body.size > CAPTION_MAX_BYTES) return setError(t.captionInvalid);
      const upload = await api<{ upload_url: string; headers: Record<string, string> }>(
        'POST',
        `/media/${item.id}/captions`,
        { language, label: languageName(language, language), size_bytes: body.size },
      );
      const sent = await fetch(upload.upload_url, { method: 'PUT', headers: upload.headers, body }).catch(
        () => null,
      );
      await read();
      if (!sent?.ok) throw new ApiError(sent?.status ?? 0, 'upload_failed');
    });
  const remove = (caption: string) =>
    run('caption', async () => {
      await api('DELETE', `/media/${item.id}/captions/${caption}`);
      await read();
      document.getElementById(id('language'))?.focus();
    });

  return (
    <details className="video-details">
      <summary>{t.videoDetails}</summary>
      <div className="stack">
        <div className="field">
          <label htmlFor={id('chapters')}>{t.chapters}</label>
          <textarea
            id={id('chapters')}
            rows={4}
            placeholder={t.chaptersExample}
            value={chapters}
            onChange={({ target }) => change({ chapters: target.value })}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id('chapters-hint')} ${id('chapters-error')}`}
          />
          <small className="sub" id={id('chapters-hint')}>
            {t.chaptersHint}
          </small>
          <p className="err" id={id('chapters-error')}>
            {error}
          </p>
        </div>
        {locked && (
          <div className="field">
            <label htmlFor={id('clip')}>{t.clip}</label>
            <select
              id={id('clip')}
              value={preview_seconds ?? ''}
              onChange={({ target }) => change({ preview_seconds: Number(target.value) || null })}
              aria-describedby={id('clip-hint')}
            >
              <option value="">{t.clipNone}</option>
              {PREVIEW_SECONDS.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {t.clipLength(seconds)}
                </option>
              ))}
            </select>
            <small className="sub" id={id('clip-hint')}>
              {t.clipHint}
            </small>
          </div>
        )}
        <div className="field">
          <label htmlFor={id('language')}>{t.captions}</label>
          {captions.length > 0 && (
            <ul className="captions">
              {captions.map((caption) => (
                <li key={caption.id}>
                  <span lang={caption.language}>{caption.label}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.captionRemove(caption.label)}
                    aria-disabled={pending !== null}
                    onClick={() => pending === null && void remove(caption.id)}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <span className="caption-add">
            <select id={id('language')} value={language} onChange={({ target }) => setLanguage(target.value)}>
              {CAPTION_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {languageName(code, locale)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              aria-describedby={id('captions-hint')}
              onClick={() => pending === null && file.current?.click()}
            >
              <Icon name="plus" size={16} />
              {captions.some((caption) => caption.language === language) ? t.captionReplace : t.captionAdd}
            </button>
          </span>
          <small className="sub" id={id('captions-hint')}>
            {t.captionsHint}
          </small>
          <p className="err" role="alert">
            {failed}
          </p>
        </div>
      </div>
      <input
        ref={file}
        type="file"
        hidden
        accept=".vtt,.srt"
        data-testid="post-caption-file"
        onChange={({ target }) => {
          const chosen = target.files?.[0];
          target.value = '';
          if (chosen) void add(chosen);
        }}
      />
    </details>
  );
}
