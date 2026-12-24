'use client';
import { useEffect, useRef, useState } from 'react';
import type { Messages } from '@/messages';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import type { Kind, useDevices } from './use-devices';

/* Was die Video-Räume zu zweit (D-7) und in der Gruppe (D-8) gemeinsam haben. */

type Devices = ReturnType<typeof useDevices>;
const MINUTE = 60_000;

/** Zeigt einen Strom an, mit Ton. */
export function Picture({
  stream,
  label,
  muted,
  hidden,
  mirrored,
}: {
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
  hidden?: boolean;
  mirrored?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={ref}
      className={mirrored ? 'mirrored' : undefined}
      aria-label={label}
      autoPlay
      playsInline
      muted={muted}
      hidden={hidden}
    />
  );
}

/** Die eigene Kamera als Strom zum Anzeigen. */
export function useStream(track: MediaStreamTrack | null) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  useEffect(() => setStream(track && new MediaStream([track])), [track]);
  return stream;
}

/** Eigenes Bild, gespiegelt wie im Spiegel. */
export function Own({ track, label }: { track: MediaStreamTrack | null; label: string }) {
  const stream = useStream(track);
  return (
    <div className="room-own">
      {track ? <Picture stream={stream} label={label} muted /> : <Icon name="cameraOff" size={26} />}
    </div>
  );
}

/** Uhr und Netz. Die Uhr läuft erst im Browser. */
export function useRoomClock() {
  const [now, setNow] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const network = () => setOnline(navigator.onLine);
    tick();
    network();
    const timer = setInterval(tick, 5000);
    addEventListener('online', network);
    addEventListener('offline', network);
    return () => {
      clearInterval(timer);
      removeEventListener('online', network);
      removeEventListener('offline', network);
    };
  }, []);
  return { now, online };
}

/** Wie lange es noch geht, von «Beginnt in» bis «Die Zeit ist um». */
export function clockText(
  t: Messages['calls']['room'],
  now: number,
  times: { starts_at: string; ends_at: string },
) {
  const [start, end] = [Date.parse(times.starts_at), Date.parse(times.ends_at)];
  if (now < start) return t.startsIn(Math.ceil((start - now) / MINUTE));
  return now < end ? t.remaining(Math.ceil((end - now) / MINUTE)) : t.overtime;
}

/** Das Handy soll während des Gesprächs nicht dunkel werden. */
export function useAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;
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
  }, [active]);
}

/** Mikrofon und Kamera ein- und ausschalten. */
export function DeviceButtons({ devices }: { devices: Devices }) {
  const t = useMessages().calls.room;
  const { audio, video } = devices.tracks;
  const microphone = Boolean(audio?.enabled);
  return (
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
}

/** Einer der Zustände ohne Bild. */
export const RoomCard = ({
  title,
  text,
  action,
  back,
}: {
  title: string;
  text: string;
  action?: { label: string; onClick: () => void };
  back: React.ReactNode;
}) => (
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

/** Bild und Ton prüfen, bevor es losgeht. */
export function Lobby({
  title,
  sub,
  devices,
  error,
  pending,
  onJoin,
  back,
}: {
  title: string;
  sub: string;
  devices: Devices;
  error: string;
  pending: boolean;
  onJoin: () => void;
  back: React.ReactNode;
}) {
  const t = useMessages().calls.room;
  const pick = (kind: Kind, list: MediaDeviceInfo[], label: string, named: (n: number) => string) =>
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
        <h1>{title}</h1>
        <p className="sub">{sub}</p>
      </div>
      <div className="mirror">
        <Own track={devices.tracks.video} label={t.you} />
        <div className="room-bar">
          <DeviceButtons devices={devices} />
        </div>
      </div>
      <p role="status">{!devices.ready ? t.starting : problem ? t[problem] : t.check}</p>
      {pick('video', devices.cameras, t.camera, t.cameraNumber)}
      {pick('audio', devices.microphones, t.microphone, t.microphoneNumber)}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions start">
        {devices.ready && problem !== 'blocked' && (
          <button type="button" className="btn primary" aria-disabled={pending} onClick={onJoin}>
            {t.join}
          </button>
        )}
        {back}
      </div>
    </div>
  );
}
