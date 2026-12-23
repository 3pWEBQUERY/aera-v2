'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { duration } from '@/lib/files';
import type { MediaItem } from '@/lib/types';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

/** Ein neuer Link wird frühestens nach dieser Zeit geholt, sonst liefe ein echter Fehler im Kreis. */
const RETRY_MS = 60_000;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const BACK = 15;
const AHEAD = 30;
/** So oft merkt sich das Konto beim Abspielen die Stelle. */
const SAVE_MS = 15_000;

/**
 * Zustand und Steuerung für Audio und Video. `load` holt erst beim Abspielen einen Link; er gilt nur eine Weile. Läuft er
 * unterwegs ab, geht es mit einem neuen an derselben Stelle weiter.
 */
export function usePlayer({
  media,
  title,
  artist,
  cover,
  remember,
  load: open,
}: {
  media: MediaItem;
  title: string;
  artist: string;
  cover: string | null | undefined;
  /** Merkt sich die Stelle im Konto (F-4). Nur für Angemeldete. */
  remember: boolean;
  load: () => Promise<unknown>;
}) {
  const t = useMessages().site;
  const { run, pending, error, setError } = useAction();
  const element = useRef<HTMLMediaElement>(null);
  const loadedAt = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(remember ? (media.progress_ms ?? 0) / 1000 : 0);
  const [length, setLength] = useState((media.duration_ms ?? 0) / 1000);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  const savedAt = useRef(0);
  /** Geht das Sichern schief, läuft es trotzdem weiter; beim nächsten Mal beginnt es dann etwas früher. */
  const save = (seconds: number, completed = false) => {
    if (!remember) return;
    savedAt.current = Date.now();
    const body = { position_ms: Math.round(seconds * 1000), completed };
    api('PUT', `/library/progress/${media.id}`, body).catch(() => {});
  };

  const load = () =>
    run('play', async () => {
      await open();
      loadedAt.current = Date.now();
      setLoaded(true);
    });
  const toggle = () => {
    const player = element.current;
    if (!loaded || !player) return void load();
    if (player.paused) player.play().catch(() => {});
    else player.pause();
  };
  const seek = (to: number) => {
    const next = Math.min(Math.max(0, to), length || Infinity);
    setTime(next);
    if (element.current?.readyState) element.current.currentTime = next;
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

  const fail = () => {
    if (!loaded) return;
    setPlaying(false);
    setWaiting(false);
    if (Date.now() - loadedAt.current > RETRY_MS) return void load();
    setLoaded(false);
    setError(t.playFailed);
  };
  const handlers = {
    onLoadedMetadata: ({ currentTarget }: Media) => {
      currentTarget.currentTime = time;
      currentTarget.playbackRate = speed;
      currentTarget.volume = volume;
      if (Number.isFinite(currentTarget.duration)) setLength(currentTarget.duration);
    },
    onTimeUpdate: ({ currentTarget }: Media) => {
      if (!currentTarget.currentTime) return;
      setTime(currentTarget.currentTime);
      if (!currentTarget.paused && Date.now() - savedAt.current > SAVE_MS) save(currentTarget.currentTime);
    },
    onPlay: ({ currentTarget }: Media) => {
      setPlaying(true);
      // Zwei Stücke zugleich will niemand hören.
      for (const other of document.querySelectorAll<HTMLMediaElement>('audio, video'))
        if (other !== currentTarget) other.pause();
    },
    onPause: ({ currentTarget }: Media) => {
      setPlaying(false);
      if (currentTarget.currentTime && !currentTarget.ended) save(currentTarget.currentTime);
    },
    onWaiting: () => setWaiting(true),
    onPlaying: () => setWaiting(false),
    onEnded: () => {
      save(0, true);
      setPlaying(false);
      setTime(0);
      if (element.current) element.current.currentTime = 0;
    },
    onError: fail,
  };
  return {
    element,
    handlers,
    fail,
    toggle,
    seek,
    error,
    loaded,
    playing,
    busy: pending !== null || waiting,
    time,
    length,
    speed,
    setSpeed,
    volume,
    setVolume,
    muted,
    setMuted,
  };
}
type Media = { currentTarget: HTMLMediaElement };

/** Zeitleiste und Tasten, für Audio und Video gleich. */
export function PlayerControls({
  player,
  kind,
  title,
  end,
}: {
  player: ReturnType<typeof usePlayer>;
  kind: 'audio' | 'video';
  title: string;
  /** Weitere Tasten am rechten Rand. */
  end?: ReactNode;
}) {
  const t = useMessages().site;
  const p = t.player;
  const {
    element,
    toggle,
    seek,
    playing,
    busy,
    time,
    length,
    speed,
    setSpeed,
    volume,
    setVolume,
    muted,
    setMuted,
  } = player;
  // Ganze Sekunden wie der Griff, sonst liefe ihm die Farbe bei kurzen Stücken davon.
  const part = Math.min(100, (Math.floor(time) / Math.max(1, Math.floor(length))) * 100);
  return (
    <>
      <input
        type="range"
        className="player-seek"
        min={0}
        max={Math.max(1, Math.floor(length))}
        step={1}
        value={Math.floor(time)}
        disabled={!length}
        style={{ '--part': `${part}%` } as React.CSSProperties}
        aria-label={p.seek(kind)}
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
              if (element.current) element.current.playbackRate = next;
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
              if (element.current) element.current.volume = next;
            }}
            onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
          />
          {end}
        </span>
      </div>
    </>
  );
}
