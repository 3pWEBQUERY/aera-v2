'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import {
  AUDIO_TYPES,
  VIDEO_TYPES,
  FILE_ENDINGS,
  MEDIA_TITLE_MAX,
  POLL_OPTION_MAX,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX,
  titleFrom,
} from '@aera/core/uploads';
import type { Conversion } from '@aera/core/video';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { duration, fileSize } from '@/lib/files';
import type { Attachment } from '@/lib/post-content';
import type { Caption } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import type { UploadedMedia } from '@/lib/upload';
import { Icon, type IconName } from '../icons';
import { useUpload } from '../use-upload';
import { VideoDetails } from './video-details';

export interface PollDraft {
  question: string;
  options: string[];
  multiple: boolean;
  /** Letzter Tag, leer ohne Ende. */
  closes: string;
}
export interface Extras {
  files: Attachment[];
  /** Null, solange der Beitrag keinen Link hat. */
  link: string | null;
  poll: PollDraft | null;
}
const FILES_MAX = 10;
/** So oft fragt der Editor, ob ein Video umgewandelt ist. */
const POLL_MS = 4000;
/** Cover oder Standbild. */
const picture = (item: Attachment) =>
  item.cover_media_id ?? (item.kind === 'video' && item.status === 'ready' ? item.id : null);
const focus = (id: string) => setTimeout(() => document.getElementById(id)?.focus());

/** Wie weit ein Video ist. Bewusst ohne `role="status"`: Sonst läse ein Screenreader alle paar Sekunden eine Zahl vor. */
export function Converting({
  state,
  percent,
  seconds_left,
  label,
}: Conversion & {
  /** Was gerade geschieht, wenn es nicht das Umwandeln ist. */
  label?: string;
}) {
  const t = useMessages().area.editor.conversion;
  const left =
    seconds_left === null ? t.unknown : seconds_left < 60 ? t.soon : t.left(leftText(seconds_left, t));
  return (
    <div className="converting">
      {state !== 'waiting' && <progress aria-label={label ?? t.label} max={100} value={percent} />}
      <small className="sub">
        {state === 'waiting' ? t.waiting : `${percent} % · ${state === 'paused' ? t.paused : left}`}
      </small>
    </div>
  );
}
/** Gerundet, denn das Tempo schwankt: unter einer Stunde auf Minuten, darüber auf Viertelstunden. */
function leftText(
  seconds: number,
  t: { minutes: (n: number) => string; hours: (h: number, m: number) => string },
) {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return t.minutes(minutes);
  const quarters = Math.ceil(minutes / 15);
  return t.hours(Math.floor(quarters / 4), (quarters % 4) * 15);
}

/** Audio, Dateien, Link und Umfrage unter dem Text (I-1). */
export function PostExtras({
  value,
  closed,
  voted,
  errors,
  upload,
  onChange,
  onFile,
  onEdit: edit,
  live,
  onConverted,
  onCaptions,
}: {
  value: Extras;
  closed: boolean;
  /** Es gibt schon Stimmen: Frage und Antworten stehen fest. */
  voted: boolean;
  errors: {
    video?: string;
    chapters?: { id: string; text: string };
    link?: string;
    poll?: string;
    closes?: string;
  };
  upload: ReturnType<typeof useUpload>;
  onChange: (change: Partial<Extras>) => void;
  /** Nach dem Hochladen hat sich die Liste vielleicht geändert, darum eigens gemeldet. */
  onFile: (file: Attachment) => void;
  onEdit: (id: string, change: Partial<Attachment>) => void;
  /** Der Beitrag ist schon erschienen. */
  live: boolean;
  /** Der Worker ist mit einem Video fertig, mit oder ohne Erfolg. */
  onCaptions: (id: string, captions: Caption[]) => void;
  onConverted: (id: string, change: Pick<Attachment, 'status' | 'duration_ms'>) => void;
}) {
  const t = useMessages().area.editor;
  const locale = useLocale();
  const video = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const image = useRef<HTMLInputElement>(null);
  /** Audio oder Video, für das gerade ein Cover gewählt wird. */
  const covering = useRef('');
  const { files, link, poll } = value;
  const [conversions, setConversions] = useState<Record<string, Conversion>>({});
  const converted = useRef(onConverted);
  useEffect(() => {
    converted.current = onConverted;
  });
  const converting = files
    .filter((item) => item.status === 'processing')
    .map((item) => item.id)
    .join();
  useEffect(() => {
    if (!converting) return;
    const ask = async () => {
      for (const id of converting.split(',')) {
        // Ohne Verbindung fragt der nächste Durchgang wieder.
        const media = await api<UploadedMedia>('GET', `/media/${id}`).catch(() => null);
        if (!media) continue;
        if (media.status !== 'processing') converted.current(id, media);
        else if (media.conversion) setConversions((all) => ({ ...all, [id]: media.conversion! }));
      }
    };
    void ask();
    const timer = setInterval(ask, POLL_MS);
    return () => clearInterval(timer);
  }, [converting]);
  const full = files.length >= FILES_MAX;
  /** Alles angekommen, der Worker prüft die Datei noch. */
  const checking = upload.busy && upload.progress === 1;
  const loading = checking ? t.checkingFile : t.loadingFile;

  const add = (icon: IconName, name: string, id: string, onClick: () => void, off = false) => (
    <button type="button" id={id} className="btn small" aria-disabled={off} onClick={() => !off && onClick()}>
      <Icon name={icon} size={16} />
      {name}
    </button>
  );
  const picker = (kind: Attachment['kind'], ref: typeof audio, accept: string) => (
    <input
      ref={ref}
      type="file"
      hidden
      accept={accept}
      data-testid={`post-${kind}-file`}
      onChange={async ({ target }) => {
        const chosen = target.files?.[0];
        target.value = '';
        if (!chosen || !upload.valid(chosen, kind)) return;
        const media = await upload.upload(chosen, kind);
        if (media)
          onFile({
            id: media.id,
            kind,
            status: media.status,
            file_name: chosen.name,
            title: titleFrom(chosen.name).slice(0, MEDIA_TITLE_MAX),
            cover_media_id: null,
            size_bytes: chosen.size,
            duration_ms: media.duration_ms,
            locked: true,
            details: kind === 'video' ? { chapters: '', preview_seconds: null, captions: [] } : undefined,
          });
      }}
    />
  );
  const setPoll = (change: Partial<PollDraft>) => onChange({ poll: { ...poll!, ...change } });
  return (
    <div className="extras">
      {files.length > 0 && (
        <ul className="attachments">
          {files.map((item) => (
            <li key={item.id}>
              {item.kind !== 'file' ? (
                <button
                  type="button"
                  className="cover-pick"
                  aria-label={item.cover_media_id ? t.coverChange(item.title) : t.coverAdd(item.title)}
                  aria-disabled={upload.busy}
                  onClick={() => {
                    if (upload.busy) return;
                    covering.current = item.id;
                    image.current?.click();
                  }}
                >
                  {picture(item) ? (
                    <img src={mediaPath(picture(item)!)} alt="" />
                  ) : (
                    <>
                      <Icon name="plus" size={16} />
                      {t.cover}
                    </>
                  )}
                </button>
              ) : (
                <span className="file-mark">
                  <Icon name="file" />
                </span>
              )}
              <div className="field">
                <label htmlFor={`file-title-${item.id}`} className="vh">
                  {t.fileTitle(item.file_name)}
                </label>
                <input
                  id={`file-title-${item.id}`}
                  maxLength={MEDIA_TITLE_MAX}
                  autoComplete="off"
                  placeholder={item.file_name}
                  value={item.title}
                  onChange={({ target }) => edit(item.id, { title: target.value })}
                />
                <small className="sub">
                  {item.duration_ms ? `${duration(item.duration_ms)} · ` : ''}
                  {fileSize(item.size_bytes, locale)}
                  {item.title.trim() !== item.file_name && ` · ${item.file_name}`}
                </small>
                {item.kind === 'video' && (
                  <small role="status" className={item.status === 'failed' ? 'err' : 'sub'}>
                    {item.status === 'processing' && (live ? t.convertingLive : t.converting)}
                    {item.status === 'failed' && t.convertFailed}
                  </small>
                )}
                {item.status === 'processing' && conversions[item.id] && (
                  <Converting {...conversions[item.id]!} />
                )}
                {item.cover_media_id && (
                  <button
                    type="button"
                    className="btn quiet small self-start"
                    onClick={() => {
                      edit(item.id, { cover_media_id: null });
                      focus(`file-title-${item.id}`);
                    }}
                  >
                    {t.coverRemove}
                  </button>
                )}
              </div>
              {closed && (
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.lockFile(item.title || item.file_name)}
                  aria-pressed={item.locked}
                  onClick={() => edit(item.id, { locked: !item.locked })}
                >
                  <Icon name={item.locked ? 'lock' : 'eye'} size={14} />
                  {item.locked ? t.imageLocked : t.imageFree}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={t.removeFile(item.title || item.file_name)}
                onClick={() => {
                  onChange({ files: files.filter((x) => x !== item) });
                  focus('post-add-file');
                }}
              >
                <Icon name="close" size={16} />
              </button>
              {item.details && item.status !== 'failed' && (
                <VideoDetails
                  item={item}
                  details={item.details}
                  locked={closed && item.locked}
                  error={errors.chapters?.id === item.id ? errors.chapters.text : undefined}
                  onChange={(details) => edit(item.id, { details })}
                  onCaptions={(captions) => onCaptions(item.id, captions)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {link !== null && (
        <div className="field">
          <label htmlFor="post-link">{t.link}</label>
          <span className="with-remove">
            <input
              id="post-link"
              type="url"
              inputMode="url"
              autoComplete="off"
              maxLength={2000}
              placeholder="https://"
              value={link}
              onChange={({ target }) => onChange({ link: target.value })}
              aria-invalid={Boolean(errors.link)}
              aria-describedby="post-link-error"
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={t.removeLink}
              onClick={() => {
                onChange({ link: null });
                focus('post-add-link');
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </span>
          <p className="err" id="post-link-error">
            {errors.link}
          </p>
        </div>
      )}
      {poll && (
        <fieldset className="poll-edit" aria-describedby="post-poll-error">
          <legend>{t.poll}</legend>
          <div className="field">
            <label htmlFor="post-question">{t.question}</label>
            <input
              id="post-question"
              maxLength={POLL_QUESTION_MAX}
              autoComplete="off"
              value={poll.question}
              readOnly={voted}
              onChange={({ target }) => setPoll({ question: target.value })}
              aria-invalid={Boolean(errors.poll)}
              aria-describedby="post-poll-error"
            />
          </div>
          {poll.options.map((option, i) => (
            <span className="with-remove" key={i}>
              <input
                id={`post-option-${i}`}
                aria-label={t.option(i + 1)}
                placeholder={t.option(i + 1)}
                maxLength={POLL_OPTION_MAX}
                autoComplete="off"
                value={option}
                readOnly={voted}
                onChange={({ target }) =>
                  setPoll({ options: poll.options.map((old, k) => (k === i ? target.value : old)) })
                }
              />
              {!voted && poll.options.length > 2 && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.removeOption(i + 1)}
                  onClick={() => {
                    setPoll({ options: poll.options.filter((_, k) => k !== i) });
                    focus(`post-option-${Math.max(0, i - 1)}`);
                  }}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </span>
          ))}
          <p className="err" id="post-poll-error">
            {errors.poll}
          </p>
          {voted ? (
            <p className="sub">{t.pollFixed}</p>
          ) : (
            <div className="poll-tools">
              {poll.options.length < POLL_OPTIONS_MAX && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setPoll({ options: [...poll.options, ''] });
                    focus(`post-option-${poll.options.length}`);
                  }}
                >
                  <Icon name="plus" size={16} />
                  {t.addOption}
                </button>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={poll.multiple}
                  onChange={({ target }) => setPoll({ multiple: target.checked })}
                />
                <span>{t.multiple}</span>
              </label>
            </div>
          )}
          <div className="field">
            <label htmlFor="post-closes">{t.closes}</label>
            <input
              id="post-closes"
              type="date"
              value={poll.closes}
              onChange={({ target }) => setPoll({ closes: target.value })}
              aria-invalid={Boolean(errors.closes)}
              aria-describedby="post-closes-error"
            />
            <p className="err" id="post-closes-error">
              {errors.closes}
            </p>
          </div>
          {!voted && (
            <button
              type="button"
              className="btn quiet self-start"
              onClick={() => {
                onChange({ poll: null });
                focus('post-add-poll');
              }}
            >
              {t.removePoll}
            </button>
          )}
        </fieldset>
      )}
      <p className="err" role="alert">
        {errors.video}
      </p>
      <div className="add-row" role="group" aria-label={t.addMore}>
        {add('film', t.addVideo, 'post-add-video', () => video.current?.click(), upload.busy || full)}
        {add('music', t.addAudio, 'post-add-audio', () => audio.current?.click(), upload.busy || full)}
        {add('file', t.addFile, 'post-add-file', () => file.current?.click(), upload.busy || full)}
        {link === null &&
          add('link', t.link, 'post-add-link', () => {
            onChange({ link: '' });
            focus('post-link');
          })}
        {!poll &&
          add('poll', t.poll, 'post-add-poll', () => {
            onChange({ poll: { question: '', options: ['', ''], multiple: false, closes: '' } });
            focus('post-question');
          })}
      </div>
      {upload.busy && (
        <div className="loading">
          <progress aria-label={loading} value={checking ? undefined : upload.progress} />
          {!checking && <span className="sub">{Math.round(upload.progress * 100)} %</span>}
          <button type="button" className="btn small" onClick={upload.cancel}>
            {t.stopUpload}
          </button>
        </div>
      )}
      <p role="status" className={upload.error ? 'err' : 'sub'}>
        {upload.error || (upload.busy ? loading : full ? t.filesFull(FILES_MAX) : '')}
      </p>
      <input
        ref={image}
        type="file"
        hidden
        accept={IMAGE_TYPES.join(',')}
        data-testid="post-cover-file"
        onChange={async ({ target }) => {
          const chosen = target.files?.[0];
          const id = covering.current;
          target.value = '';
          if (!chosen || !upload.valid(chosen)) return;
          const media = await upload.upload(chosen);
          if (media) edit(id, { cover_media_id: media.id });
        }}
      />
      {picker('video', video, [...VIDEO_TYPES, '.mkv'].join(','))}
      {picker('audio', audio, AUDIO_TYPES.join(','))}
      {picker('file', file, FILE_ENDINGS.map((ending) => `.${ending}`).join(','))}
    </div>
  );
}
