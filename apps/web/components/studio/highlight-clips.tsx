'use client';
import {
  CAPTION_LINE_MAX,
  CLIP_MAX_MS,
  CLIP_MIN_MS,
  CLIP_TEXT_MAX,
  CLIP_TITLE_MAX,
  FRAMINGS,
  type Framing,
} from '@aera/core/highlights';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import { clock, exactClock, parseClock } from '@/lib/clip-time';
import { imagePath } from '@/lib/images';
import type { HighlightClip, HighlightRunDetail, HighlightSource } from '@/lib/types';
import { Segments } from '../alerts/segments';
import { Menu } from '../area/menu';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { RunState } from './highlights';
import { Shell } from './shell';
import { Toggle } from './toggle';

const POLL_MS = 3000;

/** Zeigt am Standbild, welcher Teil im Hochformat bleibt. */
function FocusPicker({
  source,
  value,
  onChange,
}: {
  source: HighlightSource;
  value: number;
  onChange: (value: number) => void;
}) {
  const t = useMessages().highlights;
  const id = useId();
  const { poster } = source;
  const ratio = poster?.width && poster.height ? poster.width / poster.height : 16 / 9;
  // Schmaler als 9:16 ist nichts zu verschieben.
  if (ratio <= 9 / 16) return null;
  const width = (9 / 16 / ratio) * 100;
  return (
    <div className="field hl-focus">
      <label htmlFor={id}>{t.focus}</label>
      <div className="hl-frame" aria-hidden="true" style={{ aspectRatio: ratio }}>
        {poster && <img src={imagePath(poster)} alt="" />}
        <i style={{ width: `${width}%`, left: `${((100 - width) * value) / 100}%` }} />
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={value}
        aria-valuetext={t.focusValue(value)}
        onChange={({ target }) => onChange(Number(target.value))}
      />
    </div>
  );
}

function ClipForm({
  clip: existing,
  runId,
  source,
  onDone,
  onClose,
}: {
  clip?: HighlightClip;
  runId: string;
  source: HighlightSource;
  onDone: (clip: HighlightClip) => void;
  onClose: () => void;
}) {
  const t = useMessages().highlights;
  const clip = existing ?? {
    title: '',
    post_text: '',
    starts_at_ms: 0,
    ends_at_ms: Math.min(30000, source.duration_ms),
    framing: 'follow' as const,
    focus: 50,
    show_captions: true,
    show_link: true,
    captions: [],
  };
  const id = useId();
  const [framing, setFraming] = useState<Framing>(clip.framing);
  const [focus, setFocus] = useState(clip.focus);
  const [captions, setCaptions] = useState(clip.show_captions);
  const [link, setLink] = useState(clip.show_link);
  const [wrong, setWrong] = useState<{ title?: string; time?: string }>({});
  const { run, pending, error } = useAction();
  const from = exactClock(clip.starts_at_ms);
  const to = exactClock(clip.ends_at_ms);
  return (
    <FormSheet
      title={existing ? t.editTitle : t.addClip}
      action={existing ? t.save : t.addClip}
      changed={framing !== clip.framing}
      onChange={() => setWrong({})}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onSubmit={(form) => {
        const text = (name: string) => String(form.get(name) ?? '').trim();
        // Unverändert gilt die genaue Stelle, nicht die gerundete.
        const start = text('from') === from ? clip.starts_at_ms : parseClock(text('from'));
        const end = text('to') === to ? clip.ends_at_ms : parseClock(text('to'));
        const time =
          start === null || end === null
            ? t.timeWrong
            : end > source.duration_ms
              ? t.timeLate(clock(source.duration_ms))
              : end - start < CLIP_MIN_MS || end - start > CLIP_MAX_MS
                ? t.lengthWrong
                : undefined;
        const title = text('title') ? undefined : t.titleMissing;
        setWrong({ title, time });
        if (title || time) return document.getElementById(`${id}-${title ? 'title' : 'from'}`)?.focus();
        const data = {
          title: text('title'),
          post_text: text('post_text'),
          starts_at_ms: start,
          ends_at_ms: end,
          framing,
          focus,
          show_captions: captions,
          show_link: link,
        };
        void run('save', async () =>
          onDone(
            existing
              ? await api<HighlightClip>('PATCH', `/creators/me/highlight-clips/${existing.id}`, {
                  ...data,
                  captions: existing.captions.map((_, i) => text(`line-${i}`)),
                })
              : await api<HighlightClip>('POST', `/creators/me/highlights/${runId}/clips`, data),
          ),
        );
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-title`}>{t.name}</label>
        <input
          id={`${id}-title`}
          name="title"
          maxLength={CLIP_TITLE_MAX}
          autoComplete="off"
          defaultValue={clip.title}
          aria-invalid={Boolean(wrong.title)}
          aria-describedby={`${id}-title-error`}
        />
        <p className="err" id={`${id}-title-error`}>
          {wrong.title}
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-post`}>{t.postText}</label>
        <textarea
          id={`${id}-post`}
          name="post_text"
          rows={4}
          maxLength={CLIP_TEXT_MAX}
          defaultValue={clip.post_text}
        />
      </div>
      <div>
        <div className="hl-times">
          <div className="field">
            <label htmlFor={`${id}-from`}>{t.from}</label>
            <input
              id={`${id}-from`}
              name="from"
              defaultValue={from}
              autoComplete="off"
              aria-invalid={Boolean(wrong.time)}
              aria-describedby={`${id}-time-error ${id}-time-hint`}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-to`}>{t.to}</label>
            <input
              id={`${id}-to`}
              name="to"
              defaultValue={to}
              autoComplete="off"
              aria-invalid={Boolean(wrong.time)}
              aria-describedby={`${id}-time-error ${id}-time-hint`}
            />
          </div>
        </div>
        <p className="err" id={`${id}-time-error`}>
          {wrong.time}
        </p>
        <p className="sub" id={`${id}-time-hint`}>
          {t.timeHint}
        </p>
      </div>
      <div>
        <Segments
          label={t.framing}
          options={FRAMINGS.map((key) => [key, t.framings[key]])}
          value={framing}
          onChange={setFraming}
        />
        <p className="sub goal-counts" aria-live="polite">
          {t.framingHint[framing]}
        </p>
      </div>
      {framing === 'fill' && <FocusPicker source={source} value={focus} onChange={setFocus} />}
      <Toggle title={t.showLink} text={t.showLinkText} checked={link} onChange={setLink} />
      <Toggle title={t.showCaptions} text={t.showCaptionsText} checked={captions} onChange={setCaptions} />
      {clip.captions.length > 0 && (
        <fieldset className="hl-lines" hidden={!captions}>
          <legend>{t.lines}</legend>
          <p className="sub">{t.linesHint}</p>
          {clip.captions.map((line, i) => (
            <label key={line.starts_at_ms}>
              <span className="sub">{clock(line.starts_at_ms)}</span>
              <input
                name={`line-${i}`}
                aria-label={t.line(i + 1)}
                maxLength={CAPTION_LINE_MAX}
                autoComplete="off"
                defaultValue={line.text}
              />
            </label>
          ))}
        </fieldset>
      )}
    </FormSheet>
  );
}

function ClipCard({
  clip,
  onEdit,
  onRemove,
  onChange,
}: {
  clip: HighlightClip;
  onEdit: () => void;
  onRemove: () => void;
  onChange: (clip: HighlightClip) => void;
}) {
  const t = useMessages().highlights;
  const { say } = useArea();
  // Jeder Abruf bringt einen neuen Link. Der erste bleibt, sonst begänne die Wiedergabe von vorn.
  const [url] = useState(clip.url);
  const { run, pending, error } = useAction();
  const download = () =>
    run('download', async () => {
      const link = await api<{ url: string }>('POST', `/creators/me/highlight-clips/${clip.id}/download`);
      location.assign(link.url);
    });
  return (
    <li className="panel hl-clip">
      {url ? (
        <video src={`${url}#t=0.1`} controls playsInline preload="metadata" aria-label={clip.title} />
      ) : (
        <div className="hl-wait">
          <p>{clip.status === 'failed' ? t.clipFailed : t.cutting}</p>
          {clip.status === 'failed' && (
            <button
              type="button"
              className="btn small"
              aria-disabled={pending !== null}
              onClick={() =>
                void run('again', async () =>
                  onChange(await api('PATCH', `/creators/me/highlight-clips/${clip.id}`, {})),
                )
              }
            >
              {t.again}
            </button>
          )}
        </div>
      )}
      <div className="hl-text">
        <h2>{clip.title}</h2>
        <small className="sub">
          {t.span(clock(clip.starts_at_ms), clock(clip.ends_at_ms))} ·{' '}
          {t.seconds(Math.round((clip.ends_at_ms - clip.starts_at_ms) / 1000))}
        </small>
        {clip.reason && <p className="sub">{clip.reason}</p>}
        {clip.post_text && (
          <p
            className="hl-post"
            // Safari erreicht einen rollenden Text sonst nicht mit der Tastatur.
            ref={(text) => {
              if (text) text.tabIndex = text.scrollHeight > text.clientHeight ? 0 : -1;
            }}
          >
            {clip.post_text}
          </p>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="refer-actions">
          {url && (
            <button
              type="button"
              className="btn small primary"
              aria-label={`${t.download}: ${clip.title}`}
              aria-disabled={pending !== null}
              onClick={() => void download()}
            >
              <Icon name="download" size={16} />
              {t.download}
            </button>
          )}
          {clip.post_text && (
            <button
              type="button"
              className="btn small"
              aria-label={`${t.copy}: ${clip.title}`}
              onClick={() =>
                navigator.clipboard.writeText(clip.post_text).then(
                  () => say(t.copied),
                  () => say(t.copyFailed),
                )
              }
            >
              <Icon name="copy" size={16} />
              {t.copy}
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={t.edit(clip.title)} onClick={onEdit}>
            <Icon name="edit" size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label={t.removeClip(clip.title)} onClick={onRemove}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      </div>
    </li>
  );
}

/** Clips aus einem Video: ansehen, ändern, herunterladen. */
export function HighlightClips({ run: found }: { run: HighlightRunDetail }) {
  const t = useMessages().highlights;
  const { say, refresh } = useArea();
  const { create } = useMessages().area;
  const [editing, setEditing] = useState<HighlightClip | 'new' | null>(null);
  const [removing, setRemoving] = useState<HighlightClip | null>(null);
  const { run, pending, error } = useAction();
  const waiting =
    !['ready', 'failed'].includes(found.status) || found.clips.some((clip) => clip.status === 'queued');
  const fixed = found.clips.filter((clip) => clip.framing === 'fill');
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);
  return (
    <Shell
      view="highlights"
      createMenu={
        found.status === 'ready' && (
          <Menu
            className="btn primary"
            button={
              <>
                <Icon name="plus" size={18} />
                {create}
              </>
            }
          >
            <button type="button" onClick={() => setEditing('new')}>
              <Icon name="film" />
              <span>
                <strong>Highlight</strong>
                <small>{t.addClip}</small>
              </span>
            </button>
          </Menu>
        )
      }
      title={found.source.title}
      back={{ href: '/studio/highlights', label: t.title }}
    >
      <p className="sub">{t.clipsText}</p>
      {/* Clips aus der Zeit, als es nur den festen Ausschnitt gab. */}
      {!waiting && fixed.length > 0 && found.clips.every((clip) => clip.framing !== 'follow') && (
        <button
          type="button"
          className="btn"
          aria-disabled={pending !== null}
          onClick={() =>
            void run('follow', async () => {
              for (const { id } of fixed)
                await api('PATCH', `/creators/me/highlight-clips/${id}`, { framing: 'follow' });
              say(t.following);
              refresh();
            })
          }
        >
          {t.follow}
        </button>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {found.status !== 'ready' ? (
        <section className="panel">
          <div className="nothing">
            <RunState run={found} />
          </div>
        </section>
      ) : found.clips.length === 0 ? (
        <section className="panel">
          <div className="nothing">
            <p>{t.noClips}</p>
          </div>
        </section>
      ) : (
        <ul className="hl-clips">
          {found.clips.map((clip) => (
            <ClipCard
              key={`${clip.id}-${clip.revision}-${clip.status}`}
              clip={clip}
              onEdit={() => setEditing(clip)}
              onRemove={() => setRemoving(clip)}
              onChange={refresh}
            />
          ))}
        </ul>
      )}
      {editing && (
        <ClipForm
          clip={editing === 'new' ? undefined : editing}
          runId={found.id}
          source={found.source}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            say(next.status === 'queued' ? t.savedCutting : t.saved);
            setEditing(null);
            refresh();
          }}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          text={t.removeClipText}
          action={t.removeClipAction}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/creators/me/highlight-clips/${removing.id}`);
                say(t.removedClip);
                refresh();
              } finally {
                setRemoving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
