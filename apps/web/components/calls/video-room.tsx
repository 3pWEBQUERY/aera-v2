'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { CallConnection, type CallState } from '@/lib/call-connection';
import { imagePath } from '@/lib/images';
import type { PeerMedia } from '@/lib/peer-link';
import { meetingTime } from '@/lib/post-time';
import type { Call, CallRoom } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Face } from '../inbox/inbox';
import { useAction } from '../use-action';
import {
  clockText,
  DeviceButtons,
  Lobby,
  Own,
  Picture,
  RoomCard,
  useAwake,
  useRoomClock,
} from './room-parts';
import { useDevices } from './use-devices';

/** Video-Raum: Bild und Ton prüfen, beitreten, reden (D-7). */
export function VideoRoom({ call, zone }: { call: Call; zone: string }) {
  const messages = useMessages();
  const { calls } = messages;
  const t = calls.room;
  const locale = useLocale();
  const { now, online } = useRoomClock();
  const [place, setPlace] = useState<'lobby' | 'in' | 'left' | 'elsewhere'>('lobby');
  const [state, setState] = useState<CallState>('waiting');
  const [met, setMet] = useState(false);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [peer, setPeer] = useState<PeerMedia>({ camera: true, microphone: true, screen: false });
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

  useEffect(() => {
    const leave = () => connection.current?.close();
    // Wer das Fenster schliesst, soll die andere Seite nicht warten lassen.
    addEventListener('pagehide', leave);
    return () => {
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
  useAwake(place === 'in');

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

  const clock = now === null || over || early ? '' : clockText(t, now, call);
  const back = (
    <a className="btn" href={creator ? `/studio/calls/${call.id}` : `/calls/${call.id}`}>
      {t.back}
    </a>
  );
  const card = (title: string, text: string, action?: { label: string; onClick: () => void }) => (
    <RoomCard title={title} text={text} action={action} back={back} />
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
        <Own track={devices.tracks.video} label={t.you} />
        <div className="room-bar" role="group" aria-label={t.controls}>
          <span className="room-clock">{clock}</span>
          <DeviceButtons devices={devices} />
          <button type="button" className="round leave" aria-label={t.hangUp} onClick={() => stop('left')}>
            <Icon name="phone" size={22} />
          </button>
        </div>
      </main>
    );
  }

  return (
    <main id="inhalt" className="scheme-dark room quiet">
      {now === null ? null : over ? (
        place === 'lobby' ? (
          card(t.lead(name), t.over)
        ) : (
          card(t.ended, t.endedText)
        )
      ) : early ? (
        card(t.lead(name), t.early(meetingTime(call.room_opens_at, zone, locale)))
      ) : !supported ? (
        card(t.lead(name), t.unsupported)
      ) : place === 'left' ? (
        card(t.left, t.leftText, { label: t.again, onClick: () => setPlace('lobby') })
      ) : place === 'elsewhere' ? (
        card(t.elsewhere, t.elsewhereText, {
          label: t.here,
          onClick: () => setPlace('lobby'),
        })
      ) : (
        <Lobby
          title={t.lead(name)}
          sub={[call.title, clock].filter(Boolean).join(' · ')}
          devices={devices}
          error={error}
          pending={pending !== null}
          onJoin={() => void join()}
          back={back}
        />
      )}
    </main>
  );
}
