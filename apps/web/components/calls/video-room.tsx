'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { CallConnection, type CallState, type PeerMedia } from '@/lib/call-connection';
import { imagePath } from '@/lib/images';
import { meetingTime } from '@/lib/post-time';
import type { Call, CallRoom } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Face } from '../inbox/inbox';
import { useAction } from '../use-action';
import { useDevices } from './use-devices';

const MINUTE = 60_000;

/** Zeigt eine Spur oder einen ganzen Strom an. */
function Picture({
  stream,
  label,
  muted,
  hidden,
}: {
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
  hidden?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} aria-label={label} autoPlay playsInline muted={muted} hidden={hidden} />;
}

/** Eigenes Bild, gespiegelt wie im Spiegel. */
function Own({ track, label }: { track: MediaStreamTrack | null; label: string }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  useEffect(() => setStream(track && new MediaStream([track])), [track]);
  return (
    <div className="room-own">
      {track ? <Picture stream={stream} label={label} muted /> : <Icon name="cameraOff" size={26} />}
    </div>
  );
}

/** Video-Raum: Bild und Ton prüfen, beitreten, reden (D-7). */
export function VideoRoom({ call, zone }: { call: Call; zone: string }) {
  const messages = useMessages();
  const { calls } = messages;
  const t = calls.room;
  const locale = useLocale();
  const [now, setNow] = useState<number | null>(null);
  const [place, setPlace] = useState<'lobby' | 'in' | 'left' | 'elsewhere'>('lobby');
  const [state, setState] = useState<CallState>('waiting');
  const [met, setMet] = useState(false);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [peer, setPeer] = useState<PeerMedia>({ camera: true, microphone: true });
  const [online, setOnline] = useState(true);
  const connection = useRef<CallConnection | null>(null);
  const { run, pending, error } = useAction();

  const creator = call.fan !== null;
  const name = creator ? (call.fan?.display_name ?? calls.studio.fan) : call.creator.name;
  const image = !creator && call.creator.avatar ? imagePath(call.creator.avatar) : null;
  const opens = Date.parse(call.room_opens_at);
  const closes = Date.parse(call.room_closes_at);
  const valid = call.status === 'booked' || call.status === 'completed';
  const over = !valid || (now !== null && now > closes);
  const early = now !== null && now < opens;
  const supported = typeof window === 'undefined' || 'RTCPeerConnection' in window;
  const able = supported && now !== null && !over && !early;

  const devices = useDevices(
    able && (place === 'lobby' || place === 'in'),
    (kind, track) => void connection.current?.setTrack(kind, track),
  );
  const { audio, video } = devices.tracks;
  const microphone = Boolean(audio?.enabled);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const network = () => setOnline(navigator.onLine);
    tick();
    network();
    const timer = setInterval(tick, 5000);
    addEventListener('online', network);
    addEventListener('offline', network);
    const leave = () => connection.current?.close();
    // Wer das Fenster schliesst, soll die andere Seite nicht warten lassen.
    addEventListener('pagehide', leave);
    return () => {
      clearInterval(timer);
      removeEventListener('online', network);
      removeEventListener('offline', network);
      removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  const stop = (next: typeof place) => {
    connection.current?.close();
    connection.current = null;
    setRemote(null);
    setPlace(next);
  };
  useEffect(() => {
    if (over && connection.current) stop('left');
  }, [over]);
  // Das Handy soll während des Gesprächs nicht dunkel werden.
  useEffect(() => {
    if (place !== 'in') return;
    let lock: WakeLockSentinel | null = null;
    let current = true;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then(
        (next) => (current ? (lock = next) : void next.release()),
        () => {},
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [place]);

  const join = () =>
    run('join', async () => {
      const { side, ice_servers } = await api<CallRoom>('GET', `/bookings/${call.id}/room`);
      setMet(false);
      setState('waiting');
      setPlace('in');
      connection.current = new CallConnection({
        callId: call.id,
        side,
        iceServers: ice_servers,
        tracks: { ...devices.tracks },
        onState: (next) => {
          if (next === 'elsewhere') return stop('elsewhere');
          if (next === 'connected') setMet(true);
          setState(next);
        },
        onStream: setRemote,
        onPeer: setPeer,
        onClosed: () => stop('left'),
      });
    });

  const start = Date.parse(call.starts_at);
  const end = Date.parse(call.ends_at);
  const clock =
    now === null || over || early
      ? ''
      : now < start
        ? t.startsIn(Math.ceil((start - now) / MINUTE))
        : now < end
          ? t.remaining(Math.ceil((end - now) / MINUTE))
          : t.overtime;
  const back = (
    <a className="btn" href={creator ? `/studio/calls/${call.id}` : `/calls/${call.id}`}>
      {t.back}
    </a>
  );
  /** Einer der Zustände ohne Bild. */
  const card = (title: string, text: string, action?: { label: string; onClick: () => void }) => (
    <div className="room-card">
      <h1>{title}</h1>
      <p suppressHydrationWarning>{text}</p>
      <div className="actions start">
        {action && (
          <button type="button" className="btn primary" onClick={action.onClick}>
            {action.label}
          </button>
        )}
        {back}
      </div>
    </div>
  );
  const controls = (
    <>
      <button
        type="button"
        className="round"
        aria-label={microphone ? t.micOff : t.micOn}
        data-off={!microphone || undefined}
        onClick={() => void devices.toggleMicrophone()}
      >
        <Icon name={microphone ? 'mic' : 'micOff'} size={22} />
      </button>
      <button
        type="button"
        className="round"
        aria-label={video ? t.cameraOff : t.cameraOn}
        data-off={!video || undefined}
        onClick={devices.toggleCamera}
      >
        <Icon name={video ? 'camera' : 'cameraOff'} size={22} />
      </button>
    </>
  );

  if (place === 'in') {
    const connected = state === 'connected';
    const status = !online
      ? t.offline
      : state === 'waiting'
        ? (met ? t.gone : t.waiting)(name)
        : state === 'connecting'
          ? t.connecting
          : state === 'reconnecting'
            ? t.reconnecting
            : '';
    return (
      <main id="inhalt" className="scheme-dark room">
        <h1 className="vh">{t.lead(name)}</h1>
        <div className="room-stage">
          <Picture stream={remote} label={t.other(name)} hidden={!remote || !peer.camera} />
          {(!remote || !peer.camera) && <Face name={name} image={image} />}
          <p className="room-status" role="status">
            {status || (connected && !peer.microphone && t.silent(name))}
          </p>
        </div>
        <Own track={video} label={t.you} />
        <div className="room-bar" role="group" aria-label={t.controls}>
          <span className="room-clock">{clock}</span>
          {controls}
          <button type="button" className="round leave" aria-label={t.hangUp} onClick={() => stop('left')}>
            <Icon name="phone" size={22} />
          </button>
        </div>
      </main>
    );
  }

  const lobby = () => {
    const pick = (
      kind: 'audio' | 'video',
      list: MediaDeviceInfo[],
      label: string,
      named: (n: number) => string,
    ) =>
      list.length > 1 && (
        <div className="field">
          <label htmlFor={`device-${kind}`}>{label}</label>
          <select
            id={`device-${kind}`}
            value={devices.tracks[kind]?.getSettings().deviceId}
            onChange={({ target }) => void devices.choose(kind, target.value)}
          >
            {list.map((device, i) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || named(i + 1)}
              </option>
            ))}
          </select>
        </div>
      );
    const { problem } = devices;
    return (
      <div className="room-card lobby">
        <div>
          <h1>{t.lead(name)}</h1>
          <p className="sub">{[call.title, clock].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="mirror">
          <Own track={video} label={t.you} />
          <div className="room-bar">{controls}</div>
        </div>
        <p role="status">{!devices.ready ? t.starting : problem ? t[problem] : t.check}</p>
        {pick('video', devices.cameras, t.camera, t.cameraNumber)}
        {pick('audio', devices.microphones, t.microphone, t.microphoneNumber)}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          {devices.ready && problem !== 'blocked' && (
            <button
              type="button"
              className="btn primary"
              aria-disabled={pending !== null}
              onClick={() => void join()}
            >
              {t.join}
            </button>
          )}
          {back}
        </div>
      </div>
    );
  };
  return (
    <main id="inhalt" className="scheme-dark room quiet">
      {now === null
        ? null
        : over
          ? place === 'lobby'
            ? card(t.lead(name), t.over)
            : card(t.ended, t.endedText)
          : early
            ? card(t.lead(name), t.early(meetingTime(call.room_opens_at, zone, locale)))
            : !supported
              ? card(t.lead(name), t.unsupported)
              : place === 'left'
                ? card(t.left, t.leftText, { label: t.again, onClick: () => setPlace('lobby') })
                : place === 'elsewhere'
                  ? card(t.elsewhere, t.elsewhereText, {
                      label: t.here,
                      onClick: () => setPlace('lobby'),
                    })
                  : lobby()}
    </main>
  );
}
