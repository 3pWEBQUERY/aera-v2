'use client';
import { useEffect, useRef, useState } from 'react';

export type Kind = 'audio' | 'video';
export type Tracks = Record<Kind, MediaStreamTrack | null>;
/** `blocked`: Der Browser erlaubt den Zugriff nicht. */
type Problem = 'blocked' | 'noCamera' | 'noDevices' | null;

const VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
const constraints = (kind: Kind, deviceId?: string): MediaStreamConstraints => ({
  [kind]: { ...(kind === 'video' && VIDEO), ...(deviceId && { deviceId: { exact: deviceId } }) },
});

/** Kamera und Mikrofon für den Video-Raum. `onChange` erfährt jede neue Spur. */
export function useDevices(active: boolean, onChange: (kind: Kind, track: MediaStreamTrack | null) => void) {
  const [tracks, setTracks] = useState<Tracks>({ audio: null, video: null });
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const chosen = useRef<Partial<Record<Kind, string>>>({});
  const live = useRef<Tracks>({ audio: null, video: null });
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  const put = (kind: Kind, track: MediaStreamTrack | null) => {
    if (live.current[kind] !== track) live.current[kind]?.stop();
    live.current = { ...live.current, [kind]: track };
    setTracks(live.current);
    // Ausgesteckt oder von einem anderen Programm übernommen.
    if (track) track.onended = () => live.current[kind] === track && put(kind, null);
    latest.current(kind, track);
  };
  const open = async (kind: Kind) => {
    const stream = await navigator.mediaDevices.getUserMedia(constraints(kind, chosen.current[kind]));
    put(kind, stream.getTracks()[0] ?? null);
  };

  useEffect(() => {
    if (!active) return;
    let current = true;
    void (async () => {
      const media = navigator.mediaDevices;
      const get = (wanted: MediaStreamConstraints) =>
        media.getUserMedia(wanted).catch((err: DOMException) => err.name);
      // Zuerst beides zusammen, damit der Browser nur einmal fragt.
      let stream = await get({ ...constraints('audio'), ...constraints('video') });
      if (typeof stream === 'string') stream = await get(constraints('audio'));
      if (typeof stream === 'string') stream = await get(constraints('video'));
      const found = typeof stream === 'string' ? [] : stream.getTracks();
      if (!current) return found.forEach((track) => track.stop());
      for (const kind of ['audio', 'video'] as const) put(kind, found.find((t) => t.kind === kind) ?? null);
      setProblem(
        stream === 'NotAllowedError'
          ? 'blocked'
          : !found.length
            ? 'noDevices'
            : found.some(({ kind }) => kind === 'video')
              ? null
              : 'noCamera',
      );
      // Namen der Geräte verrät der Browser erst nach der Freigabe.
      setDevices(await media.enumerateDevices());
      setReady(true);
    })();
    return () => {
      current = false;
      for (const track of Object.values(live.current)) track?.stop();
      live.current = { audio: null, video: null };
      setTracks(live.current);
      setReady(false);
    };
  }, [active]);

  const listen = (audio: MediaStreamTrack, enabled: boolean) => {
    audio.enabled = enabled;
    setTracks({ ...live.current });
    latest.current('audio', audio);
  };
  return {
    tracks,
    ready,
    problem,
    cameras: devices.filter(({ kind, deviceId }) => kind === 'videoinput' && deviceId),
    microphones: devices.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId),
    async choose(kind: Kind, deviceId: string) {
      chosen.current[kind] = deviceId;
      await open(kind).catch(() => put(kind, null));
    },
    /** Ausgeschaltet gibt die Seite die Kamera frei, damit auch ihr Licht ausgeht. */
    toggleCamera: () => (live.current.video ? put('video', null) : void open('video').catch(() => {})),
    async toggleMicrophone() {
      const { audio } = live.current;
      if (!audio) return open('audio').catch(() => {});
      listen(audio, !audio.enabled);
    },
    mute() {
      const { audio } = live.current;
      if (audio?.enabled) listen(audio, false);
    },
  };
}
