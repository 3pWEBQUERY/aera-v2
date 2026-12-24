'use client';
import { HOST } from '@aera/core/group-sessions';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { GroupConnection, type GroupEnd, type Guest } from '@/lib/group-connection';
import { imagePath } from '@/lib/images';
import { meetingTime } from '@/lib/post-time';
import type { GroupRoom as Access, GroupSession } from '@/lib/types';
import { Confirm } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Face } from '../inbox/inbox';
import { useAction } from '../use-action';
import {
  clockText,
  DeviceButtons,
  Lobby,
  Picture,
  RoomCard,
  useAwake,
  useRoomClock,
  useStream,
} from './room-parts';
import { useDevices } from './use-devices';

/** Video-Raum einer Gruppe: Bild und Ton prüfen, beitreten, reden (D-8). Der Creator moderiert. */
export function GroupRoom({ session, zone }: { session: GroupSession; zone: string }) {
  const { calls, groups } = useMessages();
  const [t, g] = [calls.room, groups.room];
  const locale = useLocale();
  const { now, online } = useRoomClock();
  const [place, setPlace] = useState<'lobby' | 'in' | GroupEnd>('lobby');
  const [guests, setGuests] = useState<Guest[]>([]);
  const [sharing, setSharing] = useState(false);
  const [removing, setRemoving] = useState<Guest | null>(null);
  const connection = useRef<GroupConnection | null>(null);
  const { run, pending, error } = useAction();

  const { creator, title, seat } = session;
  const host = session.side === 'creator';
  const opens = Date.parse(session.room_opens_at);
  const closes = Date.parse(session.room_closes_at);
  const valid = host
    ? ['published', 'completed'].includes(session.status)
    : ['booked', 'completed'].includes(seat?.status ?? '');
  const over = !valid || (now !== null && now > closes);
  const early = now !== null && now < opens;
  const supported = typeof window === 'undefined' || 'RTCPeerConnection' in window;
  const able = supported && now !== null && !over && !early;

  const devices = useDevices(
    able && (place === 'lobby' || place === 'in'),
    (kind, track) => void connection.current?.setTrack(kind, track),
  );
  useAwake(place === 'in');
  const own = useStream(devices.tracks.video);

  const stop = (next: typeof place) => {
    connection.current?.close();
    connection.current = null;
    setGuests([]);
    setSharing(false);
    setRemoving(null);
    setPlace(next);
  };
  useEffect(() => {
    const leave = () => connection.current?.close();
    addEventListener('pagehide', leave);
    return () => {
      removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  useEffect(() => {
    if (over && connection.current) stop('left');
  }, [over]);
  const join = () =>
    run('join', async () => {
      const room = await api<Access>('GET', `/group-sessions/${session.id}/room`);
      connection.current?.close();
      connection.current = new GroupConnection({
        sessionId: session.id,
        room,
        tracks: { ...devices.tracks },
        onGuests: setGuests,
        onMute: devices.mute,
        onScreen: (screen) => setSharing(screen !== null),
        onEnd: stop,
      });
      setPlace('in');
    });
  const moderate = (what: 'mute' | 'remove', guest: Guest) =>
    run(what, () => api('POST', `/group-sessions/${session.id}/room/${what}`, { seat_id: guest.id }));

  const clock = now === null || over || early ? '' : clockText(t, now, session);
  const back = (
    <a className="btn" href={host ? `/studio/calls/gruppen/${session.id}` : `/calls/gruppe/${session.id}`}>
      {t.back}
    </a>
  );

  if (place === 'in') {
    // Der Creator zuerst, dann alle in der Reihenfolge, in der sie kamen, man selbst zuletzt.
    const people = [...guests].sort((a, b) => Number(b.id === HOST) - Number(a.id === HOST));
    const shown = people.find(({ media, stream }) => media.screen && stream);
    const status = !online
      ? t.offline
      : guests.some(({ state }) => state === 'reconnecting')
        ? t.reconnecting
        : guests.some(({ state }) => state === 'connecting')
          ? t.connecting
          : !host && !guests.some(({ id }) => id === HOST)
            ? g.waitingHost(creator.name)
            : !guests.length
              ? g.alone
              : sharing
                ? g.sharing
                : '';
    const canShare = host && 'getDisplayMedia' in navigator.mediaDevices;
    const tile = (guest: Guest) => {
      const { id, name, stream, media } = guest;
      const picture = stream && media.camera;
      return (
        <li key={id} className="room-tile">
          {/* Ist kein Bild zu sehen, kommt der Ton trotzdem von hier. */}
          {guest !== shown && <Picture stream={stream} label={t.other(name)} hidden={!picture} />}
          {(guest === shown || !picture) && (
            <Face name={name} image={id === HOST && creator.avatar ? imagePath(creator.avatar) : null} />
          )}
          <span className="room-name">
            {!media.microphone && <Icon name="micOff" size={16} />}
            <span>{name}</span>
            {!media.microphone && <span className="vh">, {g.muted}</span>}
          </span>
          {host && (
            <span className="room-tools">
              {media.microphone && (
                <button
                  type="button"
                  className="round small"
                  aria-label={g.mute(name)}
                  onClick={() => void moderate('mute', guest)}
                >
                  <Icon name="micOff" size={18} />
                </button>
              )}
              <button
                type="button"
                className="round small"
                aria-label={g.remove(name)}
                onClick={() => setRemoving(guest)}
              >
                <Icon name="close" size={18} />
              </button>
            </span>
          )}
        </li>
      );
    };
    const silent = !devices.tracks.audio?.enabled;
    return (
      <main id="inhalt" className="scheme-dark room crowd" data-screen={shown ? true : undefined}>
        <h1 className="vh">{title}</h1>
        {shown && (
          <div className="room-screen">
            <Picture stream={shown.stream} label={g.screen(shown.name)} />
          </div>
        )}
        <ul className="room-grid" aria-label={g.grid}>
          {people.map(tile)}
          <li className="room-tile">
            {own ? (
              <Picture stream={own} label={t.you} muted mirrored />
            ) : (
              <Face
                name={host ? creator.name : g.you}
                image={host && creator.avatar ? imagePath(creator.avatar) : null}
              />
            )}
            <span className="room-name">
              {silent && <Icon name="micOff" size={16} />}
              <span>{g.you}</span>
              {silent && <span className="vh">, {g.muted}</span>}
            </span>
          </li>
        </ul>
        <div className="room-top">
          <p className="room-status" role="status">
            {status}
          </p>
          <p className="room-status" role="alert">
            {error}
          </p>
        </div>
        <div className="room-bar" role="group" aria-label={t.controls}>
          <span className="room-clock">
            {[clock, guests.length > 0 && g.people(guests.length + 1)].filter(Boolean).join(' · ')}
          </span>
          <DeviceButtons devices={devices} />
          {canShare && (
            <button
              type="button"
              className="round"
              aria-label={sharing ? g.stopShare : g.share}
              data-on={sharing || undefined}
              onClick={() =>
                void run('share', async () =>
                  sharing ? connection.current?.stopSharing() : connection.current?.share(),
                )
              }
            >
              <Icon name="device" size={22} />
            </button>
          )}
          <button type="button" className="round leave" aria-label={t.hangUp} onClick={() => stop('left')}>
            <Icon name="phone" size={22} />
          </button>
        </div>
        {removing && (
          <Confirm
            title={g.removeTitle(removing.name)}
            text={g.removeText}
            action={g.removeAction}
            pending={pending === 'remove'}
            onClose={() => setRemoving(null)}
            onConfirm={() => void moderate('remove', removing).then(() => setRemoving(null))}
          />
        )}
      </main>
    );
  }

  const card = (heading: string, text: string, again?: string) => (
    <RoomCard
      title={heading}
      text={text}
      action={again ? { label: again, onClick: () => setPlace('lobby') } : undefined}
      back={back}
    />
  );
  const content = () => {
    if (now === null) return null;
    if (over) return place === 'lobby' ? card(title, t.over) : card(t.ended, t.endedText);
    if (early) return card(title, g.early(meetingTime(session.room_opens_at, zone, locale)));
    if (!supported) return card(title, t.unsupported);
    if (place === 'left') return card(t.left, t.leftText, t.again);
    if (place === 'elsewhere') return card(t.elsewhere, g.elsewhereText, t.here);
    if (place === 'removed') return card(g.removed, g.removedText);
    return (
      <Lobby
        title={title}
        sub={[!host && calls.fan.with(creator.name), clock].filter(Boolean).join(' · ')}
        devices={devices}
        error={error}
        pending={pending !== null}
        onJoin={() => void join()}
        back={back}
      />
    );
  };
  return (
    <main id="inhalt" className="scheme-dark room quiet">
      {content()}
    </main>
  );
}
