import { HOST, type GroupEvent } from '@aera/core/group-sessions';
import { PeerLink, type Kind, type LinkState, type PeerMedia } from './peer-link';
import { RoomSocket } from './room-socket';
import type { GroupRoom } from './types';

/** Eine andere Person in der Runde. */
export interface Guest {
  /** Kennung ihres Platzes, beim Creator `HOST`. */
  id: string;
  name: string;
  state: LinkState;
  stream: MediaStream | null;
  media: PeerMedia;
}
export type GroupEnd = 'left' | 'elsewhere' | 'removed';

/** Das eigene Bild geht an jede Person einzeln, darum kleiner als zu zweit. */
const VIDEO_BITRATE = 500_000;
const SHRINK = 2;
const SCREEN_BITRATE = 1_000_000;

/** Verbindung in der Gruppe (D-8): eine zu jeder anderen Person. Der Server reicht nur Meldungen weiter. */
export class GroupConnection {
  private readonly socket: RoomSocket<GroupEvent>;
  private readonly people = new Map<string, { link: PeerLink; guest: Guest }>();
  private readonly tracks: Record<Kind, MediaStreamTrack | null>;
  private camera: MediaStreamTrack | null;
  private screen: MediaStreamTrack | null = null;
  private closed = false;

  constructor(
    private readonly options: {
      sessionId: string;
      room: GroupRoom;
      tracks: Record<Kind, MediaStreamTrack | null>;
      onGuests: (guests: Guest[]) => void;
      /** Der Creator bittet um Ruhe. */
      onMute: () => void;
      /** Null, sobald der eigene Bildschirm nicht mehr zu sehen ist. */
      onScreen: (screen: MediaStreamTrack | null) => void;
      onEnd: (reason: GroupEnd) => void;
    },
  ) {
    this.tracks = { ...options.tracks };
    this.camera = options.tracks.video;
    this.socket = new RoomSocket<GroupEvent>({
      path: `/group-sessions/${options.sessionId}`,
      onEvent: (event) => this.receive(event),
      onClosed: () => this.end('left'),
    });
  }

  async setTrack(kind: Kind, track: MediaStreamTrack | null) {
    if (kind === 'video') this.camera = track;
    // Solange der Bildschirm zu sehen ist, wartet die Kamera.
    if (kind === 'video' && this.screen) return;
    await this.put(kind, track);
  }
  private async put(kind: Kind, track: MediaStreamTrack | null) {
    this.tracks[kind] = track;
    await Promise.all([...this.people.values()].map(({ link }) => link.setTrack(kind, track)));
  }

  /** Zeigt den Bildschirm anstelle der Kamera. Bricht jemand die Auswahl ab, bleibt alles, wie es ist. */
  async share() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } } });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') return;
      throw err;
    }
    const track = stream.getVideoTracks()[0]!;
    if (this.closed) return track.stop();
    track.contentHint = 'detail';
    // Der Browser hat dafür auch einen eigenen Knopf.
    track.onended = () => void this.stopSharing();
    this.screen = track;
    this.options.onScreen(track);
    await this.put('video', track);
  }
  async stopSharing() {
    const { screen } = this;
    if (!screen) return;
    this.screen = null;
    screen.onended = null;
    screen.stop();
    this.options.onScreen(null);
    await this.put('video', this.camera);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    void this.stopSharing();
    for (const { link } of this.people.values()) link.close();
    this.people.clear();
    this.socket.close();
  }
  private end(reason: GroupEnd) {
    this.close();
    this.options.onEnd(reason);
  }

  private async receive(event: GroupEvent) {
    const { me } = this.options.room;
    if (event.kind === 'removed') {
      if (event.person === me) return this.end('removed');
      return this.forget(event.person);
    }
    if (event.kind === 'mute') return this.options.onMute();
    if (event.from === me) return event.kind === 'join' ? this.end('elsewhere') : undefined;
    const known = this.people.get(event.from);
    // Späte Meldungen von jemandem, der schon gegangen ist, ergeben keine neue Kachel.
    if (!known && !['join', 'here', 'description'].includes(event.kind)) return;
    const person = known ?? this.add(event.from, event.name);
    person.guest.name = event.name;
    await person.link.receive(event);
  }

  private add(id: string, name: string) {
    const { me, ice_servers } = this.options.room;
    const media: PeerMedia = { camera: true, microphone: true, screen: false };
    const guest: Guest = { id, name, state: 'connecting', stream: null, media };
    const change = (next: Partial<Guest>) => {
      Object.assign(guest, next);
      this.show();
    };
    const link = new PeerLink({
      // Zuerst zählt der Creator, unter Fans die kleinere Kennung.
      offers: me === HOST || (id !== HOST && me < id),
      iceServers: ice_servers,
      sparing: true,
      tracks: this.tracks,
      screen: () => this.screen !== null,
      bitrate: () => (this.screen ? SCREEN_BITRATE : VIDEO_BITRATE),
      shrink: SHRINK,
      send: (signal) => this.socket.send({ to: id, signal: { session: this.socket.session, ...signal } }),
      onState: (state) => (state === 'waiting' ? this.forget(id) : change({ state })),
      onStream: (stream) => change({ stream }),
      onPeer: (next) => change({ media: next }),
    });
    const person = { link, guest };
    this.people.set(id, person);
    this.show();
    return person;
  }
  private forget(id: string) {
    const person = this.people.get(id);
    if (!person) return;
    this.people.delete(id);
    person.link.close();
    this.show();
  }
  private show() {
    if (!this.closed) this.options.onGuests([...this.people.values()].map(({ guest }) => ({ ...guest })));
  }
}
