'use client';
import { titleFrom } from '@aera/core/uploads';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { duration, linkTo } from '@/lib/files';
import { mediaPath } from '@/lib/images';
import type { MediaItem } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

/** Ein neuer Link wird frühestens nach dieser Zeit geholt, sonst liefe ein echter Fehler im Kreis. */
const RETRY_MS = 60_000;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const BACK = 15;
const AHEAD = 30;
/** So oft merkt sich das Konto beim Hören die Stelle. */
const SAVE_MS = 15_000;

/**
 * Player im Querformat mit dem Cover als Bild. Holt den Link zum Bucket erst beim Abspielen. Er gilt nur kurz; läuft er
 * unterwegs ab, geht es mit einem neuen an derselben Stelle weiter.
 */
export function AudioPlayer({
  media,
  artist,
  remember = false,
}: {
  media: MediaItem;
  artist: string;
  /** Merkt sich die Stelle im Konto (F-4). Nur für Angemeldete. */
  remember?: boolean;
}) {
  const t = useMessages().site;
  const p = t.player;
  const title = media.title ?? titleFrom(media.file_name);
  const cover = media.cover_media_id && mediaPath(media.cover_media_id);
  const { run, pending, error, setError } = useAction();
  const audio = useRef<HTMLAudioElement>(null);
  const loaded = useRef(0);
  const [src, setSrc] = useState('');
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(remember ? (media.progress_ms ?? 0) / 1000 : 0);
  const [length, setLength] = useState((media.duration_ms ?? 0) / 1000);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  const savedAt = useRef(0);
  /** Geht das Sichern schief, hört man trotzdem weiter; beim nächsten Mal beginnt es dann etwas früher. */
  const save = (seconds: number, completed = false) => {
    if (!remember) return;
    savedAt.current = Date.now();
    const body = { position_ms: Math.round(seconds * 1000), completed };
    api('PUT', `/library/progress/${media.id}`, body).catch(() => {});
  };

  const load = () =>
    run('play', async () => {
      const url = await linkTo(media.id);
      loaded.current = Date.now();
      setSrc(url);
    });
  const toggle = () => {
    const player = audio.current;
    if (!src || !player) return void load();
    if (player.paused) player.play().catch(() => {});
    else player.pause();
  };
  const seek = (to: number) => {
    const next = Math.min(Math.max(0, to), length || Infinity);
    setTime(next);
    if (audio.current?.readyState) audio.current.currentTime = next;
  };

  /** Titel, Cover und Tasten auf dem Sperrbildschirm und für Kopfhörer. */
  const keys = useRef({ toggle, seek, time });
  useEffect(() => {
    keys.current = { toggle, seek, time };
  });
  useEffect(() => {
    if (!playing || !('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({ title, artist, artwork: cover ? [{ src: cover }] : [] });
    const actions: [MediaSessionAction, () => void][] = [
      ['play', () => keys.current.toggle()],
      ['pause', () => keys.current.toggle()],
      ['seekbackward', () => keys.current.seek(keys.current.time - BACK)],
      ['seekforward', () => keys.current.seek(keys.current.time + AHEAD)],
    ];
    for (const [name, action] of actions) session.setActionHandler(name, action);
  }, [playing, title, artist, cover]);

  const part = length ? Math.min(100, (time / length) * 100) : 0;
  const busy = pending !== null || waiting;
  return (
    <section className={cover ? 'player' : 'player plain'} aria-label={p.label(title)}>
      {cover ? <img src={cover} alt="" /> : <Icon name="music" size={72} />}
      <audio
        ref={audio}
        key={src}
        src={src || undefined}
        autoPlay
        muted={muted}
        onLoadedMetadata={({ currentTarget }) => {
          currentTarget.currentTime = time;
          currentTarget.playbackRate = speed;
          currentTarget.volume = volume;
          if (Number.isFinite(currentTarget.duration)) setLength(currentTarget.duration);
        }}
        onTimeUpdate={({ currentTarget }) => {
          if (!currentTarget.currentTime) return;
          setTime(currentTarget.currentTime);
          if (!currentTarget.paused && Date.now() - savedAt.current > SAVE_MS)
            save(currentTarget.currentTime);
        }}
        onPlay={({ currentTarget }) => {
          setPlaying(true);
          // Zwei Stücke zugleich will niemand hören.
          for (const other of document.querySelectorAll('audio')) if (other !== currentTarget) other.pause();
        }}
        onPause={({ currentTarget }) => {
          setPlaying(false);
          if (currentTarget.currentTime && !currentTarget.ended) save(currentTarget.currentTime);
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onEnded={() => {
          save(0, true);
          setPlaying(false);
          setTime(0);
          if (audio.current) audio.current.currentTime = 0;
        }}
        onError={() => {
          if (!src) return;
          setPlaying(false);
          setWaiting(false);
          if (Date.now() - loaded.current > RETRY_MS) return void load();
          setSrc('');
          setError(t.playFailed);
        }}
      />
      <div className="player-panel">
        <div className="player-title">
          <strong>{title}</strong>
          <small>{artist}</small>
        </div>
        <input
          type="range"
          className="player-seek"
          min={0}
          max={Math.max(1, Math.floor(length))}
          step={1}
          value={Math.floor(time)}
          disabled={!length}
          style={{ '--part': `${part}%` } as React.CSSProperties}
          aria-label={p.seek}
          aria-valuetext={p.position(duration(time * 1000), duration(length * 1000))}
          onChange={({ target }) => seek(Number(target.value))}
          // Im Editor schickte die Eingabetaste sonst den Beitrag ab.
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
        <div className="player-row">
          <span className="player-time">
            {duration(time * 1000)}
            {length > 0 && <span> / {duration(length * 1000)}</span>}
          </span>
          <button type="button" aria-label={p.back(BACK)} onClick={() => seek(time - BACK)}>
            <span className="player-skip">
              <Icon name="rewind" size={30} />
              <b>{BACK}</b>
            </span>
          </button>
          <button
            type="button"
            className="player-main"
            aria-label={`${playing ? p.pause : t.play} ${title}`}
            aria-busy={busy}
            onClick={toggle}
          >
            <Icon name={playing ? 'pause' : 'play'} size={24} />
          </button>
          <button type="button" aria-label={p.ahead(AHEAD)} onClick={() => seek(time + AHEAD)}>
            <span className="player-skip">
              <Icon name="forward" size={30} />
              <b>{AHEAD}</b>
            </span>
          </button>
          <span className="player-end">
            <button
              type="button"
              className="player-speed"
              aria-label={p.speed(speed)}
              onClick={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
                setSpeed(next);
                if (audio.current) audio.current.playbackRate = next;
              }}
            >
              {speed}×
            </button>
            <button
              type="button"
              aria-label={muted ? p.unmute : p.mute}
              onClick={() => {
                setMuted(!muted);
              }}
            >
              <Icon name={muted ? 'muted' : 'volume'} size={20} />
            </button>
            <input
              type="range"
              className="player-seek player-volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              style={{ '--part': `${muted ? 0 : volume * 100}%` } as React.CSSProperties}
              aria-label={p.volume}
              onChange={({ target }) => {
                const next = Number(target.value);
                setVolume(next);
                setMuted(next === 0);
                if (audio.current) audio.current.volume = next;
              }}
              onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
            />
          </span>
        </div>
        <p className="player-error" role="alert">
          {error}
        </p>
      </div>
    </section>
  );
}
