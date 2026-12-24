'use client';
import { titleFrom } from '@aera/core/uploads';
import type Hls from 'hls.js/light';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { duration } from '@/lib/files';
import { mediaPath } from '@/lib/images';
import type { MediaItem } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { PlayerControls, usePlayer } from './player';

/** So lange bleibt die Steuerung nach der letzten Bewegung stehen. */
const IDLE_MS = 2500;
/** So viele Sekunden sammelt der Player, bevor er sie meldet. */
const REPORT_SECONDS = 15;

/**
 * Video in adaptiver Qualität (I-6). hls.js holt die Abschnitte passend zur Leitung; wo es nicht läuft, spielt der
 * Browser die Liste selbst.
 */
export function VideoPlayer({
  media,
  artist,
  remember = false,
  onEnded,
}: {
  media: MediaItem;
  artist: string;
  remember?: boolean;
  onEnded?: () => void;
}) {
  const p = useMessages().site.player;
  const title = media.title ?? titleFrom(media.file_name);
  const cover = mediaPath(media.cover_media_id ?? media.id);
  const frame = useRef<HTMLElement>(null);
  const hls = useRef<Hls>(null);
  const token = useRef('');
  /** Wie `token`, für die Untertitel. Neu bei jedem Laden. */
  const [access, setAccess] = useState('');
  /** Gewählte Untertitel, -1 ohne. */
  const [caption, setCaption] = useState(-1);

  async function load() {
    const [{ default: Player }, link] = await Promise.all([
      import('hls.js/light'),
      api<{ url: string; playback_token: string }>('POST', `/media/${media.id}/link`).catch((err) => {
        const paused = err instanceof ApiError && err.code === 'plan_limit_reached';
        throw paused ? new ApiError(err.status, 'video_paused') : err;
      }),
    ]);
    const video = player.element.current as HTMLVideoElement | null;
    if (!video) return;
    token.current = link.playback_token;
    setAccess(link.playback_token);
    // Über die eigene Adresse, auch auf der Domain eines Creators.
    const { pathname, search } = new URL(link.url);
    hls.current?.destroy();
    hls.current = null;
    if (Player.isSupported()) {
      let repaired = false;
      const stream = new Player({
        enableWorker: false,
        startPosition: player.time,
        capLevelToPlayerSize: true,
      });
      stream.on(Player.Events.ERROR, (_, { fatal, type }) => {
        if (!fatal) return;
        if (type === Player.ErrorTypes.MEDIA_ERROR && !repaired) {
          repaired = true;
          stream.recoverMediaError();
        } else failed.current();
      });
      stream.loadSource(pathname + search);
      stream.attachMedia(video);
      hls.current = stream;
    } else video.src = pathname + search;
    video.play().catch(() => {});
  }
  const player = usePlayer({ media, title, artist, cover, remember, load });
  const failed = useRef(player.fail);
  useEffect(() => {
    failed.current = player.fail;
  });
  useEffect(() => () => hls.current?.destroy(), []);

  /** Abgespielte Sekunden, die der Tarif des Creators zählt (S-7). Geht eine Meldung verloren, ist das kein Fehler. */
  const watched = useRef({ at: 0, seconds: 0 });
  const report = () => {
    const seconds = Math.round(watched.current.seconds);
    if (!seconds || !token.current) return;
    watched.current.seconds = 0;
    api('POST', `/media/${media.id}/playback`, { playback_token: token.current, seconds }).catch(() => {});
  };
  const count = (now: number) => {
    const step = now - watched.current.at;
    watched.current.at = now;
    // Grössere Schritte sind Sprünge.
    if (step > 0 && step < 2) watched.current.seconds += step;
    if (watched.current.seconds >= REPORT_SECONDS) report();
  };

  const [started, setStarted] = useState(false);
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = () => {
    setIdle(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const hidden = idle && player.playing;

  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  function toggleFull() {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (frame.current?.requestFullscreen) return void frame.current.requestFullscreen().catch(() => {});
    // Das iPhone kennt nur das Vollbild des Videos selbst.
    (player.element.current as { webkitEnterFullscreen?: () => void } | null)?.webkitEnterFullscreen?.();
  }

  const captions = media.captions ?? [];
  const captionCode = captions[caption]?.language.toUpperCase() ?? 'CC';
  useEffect(() => {
    const tracks = (player.element.current as HTMLVideoElement | null)?.textTracks;
    for (let i = 0; i < (tracks?.length ?? 0); i++) tracks![i]!.mode = i === caption ? 'showing' : 'disabled';
  }, [caption, access, player.element]);
  /** Solange die Steuerung unten steht, rücken die Untertitel nach oben. */
  useEffect(() => {
    const track = (player.element.current as HTMLVideoElement | null)?.textTracks[caption];
    if (!track) return;
    const place = () => {
      for (const cue of Array.from(track.cues ?? []) as VTTCue[])
        if (cue.line === (hidden ? 0 : 'auto')) cue.line = hidden ? 'auto' : 0;
    };
    place();
    // Gleich nach dem Einschalten fehlt der Text noch.
    track.addEventListener('cuechange', place);
    return () => track.removeEventListener('cuechange', place);
  }, [hidden, caption, access, player.element]);

  const chapters = media.chapters ?? [];
  const current = started ? chapters.findLastIndex((item) => item.starts_at_ms <= player.time * 1000) : -1;

  const { handlers } = player;
  return (
    <>
      <section
        ref={frame}
        className={`player film${hidden ? ' idle' : ''}`}
        style={{ aspectRatio: media.width && media.height ? `${media.width} / ${media.height}` : undefined }}
        aria-label={p.label('video', title)}
        onPointerMove={(event) => event.pointerType === 'mouse' && wake()}
        onKeyDown={wake}
        onFocus={wake}
      >
        <video
          ref={player.element as React.Ref<HTMLVideoElement>}
          playsInline
          muted={player.muted}
          {...handlers}
          onTimeUpdate={(event) => {
            count(event.currentTarget.currentTime);
            handlers.onTimeUpdate(event);
          }}
          onPlay={(event) => {
            setStarted(true);
            wake();
            handlers.onPlay(event);
          }}
          onPause={(event) => {
            report();
            handlers.onPause(event);
          }}
          onEnded={() => {
            handlers.onEnded();
            onEnded?.();
          }}
          onClick={({ nativeEvent }) => {
            // Beim Tippen erscheint zuerst die Steuerung, mit der Maus ist sie schon da.
            if (hidden && (nativeEvent as PointerEvent).pointerType !== 'mouse') return wake();
            wake();
            player.toggle();
          }}
        >
          {access &&
            captions.map(({ id, language, label }) => (
              <track
                key={id}
                kind="subtitles"
                srcLang={language}
                label={label}
                src={`/v1/media/${media.id}/captions/${id}?token=${access}`}
              />
            ))}
        </video>
        {!started && <img src={cover} alt={media.alt_text ?? ''} />}
        <div className="player-panel">
          <div className="player-title">
            <strong>{title}</strong>
            <small>{artist}</small>
          </div>
          <PlayerControls
            player={player}
            kind="video"
            title={title}
            end={
              <>
                {captions.length > 0 && (
                  <button
                    type="button"
                    className="player-speed"
                    aria-label={p.captions(captionCode, captions[caption]?.label)}
                    onClick={() => setCaption(caption + 1 < captions.length ? caption + 1 : -1)}
                  >
                    {captionCode}
                  </button>
                )}
                <button type="button" aria-label={full ? p.exitFull : p.full} onClick={toggleFull}>
                  <Icon name={full ? 'shrink' : 'expand'} size={20} />
                </button>
              </>
            }
          />
          <p className="player-error" role="alert">
            {player.error}
          </p>
        </div>
      </section>
      {chapters.length > 0 && (
        <ol className="chapters" aria-label={p.chapters}>
          {chapters.map((item, i) => (
            <li key={item.starts_at_ms}>
              <button
                type="button"
                aria-current={i === current ? 'true' : undefined}
                onClick={() => {
                  player.seek(item.starts_at_ms / 1000);
                  if (!player.playing) player.toggle();
                }}
              >
                <span>{duration(item.starts_at_ms)}</span>
                {item.title}
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
