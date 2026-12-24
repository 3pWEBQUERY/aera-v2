'use client';
import { HIGHLIGHT_SOURCE_MIN_MS } from '@aera/core/highlights';
import { VIDEO_TYPES } from '@aera/core/uploads';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { clock } from '@/lib/clip-time';
import { imagePath } from '@/lib/images';
import { postDate } from '@/lib/post-time';
import { mayOpen } from '@/lib/team';
import type { HighlightOverview, HighlightRun, HighlightSource } from '@/lib/types';
import { uploadMedia } from '@/lib/upload';
import { useArea } from '../area/area';
import { Converting } from '../area/post-extras';
import { Confirm, FormSheet } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

const POLL_MS = 4000;
const isOpen = (run: HighlightRun) => !['ready', 'failed'].includes(run.status);

const Poster = ({ source }: { source: HighlightSource }) => (
  <span className="hl-poster" aria-hidden="true">
    {source.poster ? <img src={imagePath(source.poster)} alt="" /> : <Icon name="film" size={20} />}
  </span>
);

/** Stand einer Suche. Bewusst ohne `role="status"`, wie beim Umwandeln eines Videos. */
export function RunState({ run }: { run: HighlightRun }) {
  const t = useMessages().highlights;
  if (run.status === 'failed') return <small className="err">{t.failed[run.error ?? 'interrupted']}</small>;
  if (run.status === 'ready') return <small>{t.clips(run.clip_count)}</small>;
  return (
    <>
      <small>{run.converting ? t.converting : t.states[run.status]}</small>
      {run.progress && (
        <Converting {...run.progress} label={run.converting ? undefined : t.states.transcribing} />
      )}
    </>
  );
}

/** Ein schon hochgeladenes Video aussuchen. */
function Picker({
  sources,
  free,
  onDone,
  onClose,
}: {
  sources: HighlightSource[];
  free: number;
  onDone: (id: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useMessages().highlights;
  const { run, pending, error, setError } = useAction();
  const { data } = useArea();
  const locale = useLocale();
  return (
    <FormSheet
      title={t.pick}
      action={t.start}
      pending={pending !== null}
      error={error}
      onChange={() => setError('')}
      onClose={onClose}
      onSubmit={(form) => {
        const id = form.get('video');
        if (!id) return setError(t.pickMissing);
        void run('start', () => onDone(String(id)));
      }}
    >
      {sources.length === 0 ? (
        <p>{t.noVideos}</p>
      ) : (
        <fieldset className="hl-sources">
          <legend>{t.pickLabel}</legend>
          {sources.map((source) => {
            const tooLong = source.duration_ms / 60_000 > free;
            return (
              <label key={source.id} className="hl-source">
                <input type="radio" name="video" value={source.id} disabled={tooLong} />
                <Poster source={source} />
                <span className="post-info">
                  <strong>{source.title}</strong>
                  <small>
                    {clock(source.duration_ms)} · {postDate(source.created_at, data.user.time_zone, locale)}
                  </small>
                  {tooLong && <small>{t.tooLong}</small>}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
    </FormSheet>
  );
}

/** Highlights im Studio: ein Video wählen oder hochladen, darunter alle Suchen. */
export function Highlights({
  overview,
  sources,
}: {
  overview: HighlightOverview;
  sources: HighlightSource[];
}) {
  const t = useMessages().highlights;
  const locale = useLocale();
  const { data, say, refresh } = useArea();
  const { available, usage, items } = overview;
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState<HighlightRun | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const upload = useRef<AbortController>(null);
  const file = useRef<HTMLInputElement>(null);
  const { run, pending, error } = useAction();
  const free = Math.max(0, usage.limit_minutes - usage.used_minutes);
  const waiting = items.some(isOpen);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);
  useEffect(() => () => upload.current?.abort(), []);

  const start = async (media_id: string) => {
    await api('POST', '/creators/me/highlights', { media_id });
    setPicking(false);
    say(t.started);
    refresh();
  };
  const send = (chosen: File) =>
    run('upload', async () => {
      const control = new AbortController();
      upload.current = control;
      setPart(0);
      try {
        const media = await uploadMedia(chosen, {
          kind: 'video',
          purpose: 'content',
          signal: control.signal,
          onProgress: setPart,
        });
        // Manche Formate kennt der Browser nicht. Die Dauer steht dann erst nach dem Umwandeln fest.
        if (media.duration_ms === null) return say(t.later);
        if (media.duration_ms < HIGHLIGHT_SOURCE_MIN_MS) throw new ApiError(422, 'video_too_short');
        await start(media.id);
      } catch (err) {
        if (!control.signal.aborted) throw err;
      } finally {
        setPart(null);
      }
    });

  const add =
    usage.limit_minutes === 0 ? (
      <>
        <p>{t.notInPlan}</p>
        {mayOpen(data.user, '/studio/tarif') && (
          <Link className="btn primary" href="/studio/tarif">
            {t.toPlans}
          </Link>
        )}
      </>
    ) : !available ? (
      <p>{t.unavailable}</p>
    ) : part !== null ? (
      <div className="loading hl-loading">
        <progress aria-label={t.uploading} value={part} />
        <span className="sub">{t.uploading}</span>
        <button type="button" className="btn small" onClick={() => upload.current?.abort()}>
          {t.stop}
        </button>
      </div>
    ) : (
      <>
        <div className="refer-actions hl-start">
          <button type="button" className="btn primary" onClick={() => setPicking(true)}>
            <Icon name="film" size={18} />
            {t.pick}
          </button>
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() => pending === null && file.current?.click()}
          >
            <Icon name="upload" size={18} />
            {t.upload}
          </button>
          <input
            ref={file}
            type="file"
            hidden
            aria-label={t.upload}
            accept={VIDEO_TYPES.join(',')}
            onChange={({ target }) => {
              const [chosen] = target.files ?? [];
              target.value = '';
              if (chosen) void send(chosen);
            }}
          />
        </div>
        <p className="sub">{t.time}</p>
      </>
    );
  return (
    <Shell view="highlights">
      <p className="sub">{t.intro}</p>
      <section className="panel" aria-labelledby="hl-new">
        <header className="between">
          <h2 id="hl-new">{t.fresh}</h2>
          {usage.limit_minutes > 0 && (
            <span className="sub">
              {t.left(free.toLocaleString(locale), usage.limit_minutes.toLocaleString(locale))}
            </span>
          )}
        </header>
        <div className="nothing">{add}</div>
      </section>
      <p className="err" role="alert">
        {error}
      </p>
      {items.length > 0 && (
        <section className="panel" aria-labelledby="hl-runs">
          <header>
            <h2 id="hl-runs">{t.runs}</h2>
          </header>
          <ul>
            {items.map((item) => {
              const info = (
                <>
                  <Poster source={item.source} />
                  <span className="post-info">
                    <strong>{item.source.title}</strong>
                    <RunState run={item} />
                    <small>
                      {clock(item.source.duration_ms)} ·{' '}
                      {postDate(item.created_at, data.user.time_zone, locale)}
                    </small>
                  </span>
                </>
              );
              return (
                <li key={item.id} className="post-row">
                  {item.status === 'ready' ? (
                    <Link className="post-open" href={`/studio/highlights/${item.id}`}>
                      {info}
                    </Link>
                  ) : (
                    <div className="post-open">{info}</div>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.remove(item.source.title)}
                    onClick={() => setRemoving(item)}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {picking && <Picker sources={sources} free={free} onDone={start} onClose={() => setPicking(false)} />}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.source.title)}
          text={t.removeText}
          action={t.removeAction}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/creators/me/highlights/${removing.id}`);
                say(t.removed);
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
