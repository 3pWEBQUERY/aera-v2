import type { CallEvent, CallSide } from '@aera/core/calls';
import { PeerLink, type Kind, type LinkOptions, type LinkState } from './peer-link';
import { RoomSocket } from './room-socket';

/** `elsewhere`: Dieselbe Person ist in einem anderen Fenster beigetreten. */
export type CallState = LinkState | 'elsewhere';

/** Genug für ein scharfes Bild zu zweit, ohne ein Handynetz zu überlasten. */
const VIDEO_BITRATE = 1_500_000;

/** Verbindung zu zweit (D-7). Der Server reicht nur Meldungen weiter, das Angebot macht immer der Creator. */
export class CallConnection {
  private readonly socket: RoomSocket<CallEvent>;
  private readonly link: PeerLink;

  constructor(
    private readonly options: Pick<LinkOptions, 'iceServers' | 'tracks' | 'onStream' | 'onPeer'> & {
      callId: string;
      side: CallSide;
      onState: (state: CallState) => void;
      onClosed: () => void;
    },
  ) {
    const { callId, side, onClosed, ...link } = options;
    this.socket = new RoomSocket<CallEvent>({
      path: `/bookings/${callId}`,
      onEvent: (event) => this.receive(event),
      onClosed,
    });
    this.link = new PeerLink({
      ...link,
      offers: side === 'creator',
      bitrate: () => VIDEO_BITRATE,
      send: (signal) => this.socket.send({ session: this.socket.session, ...signal }),
    });
  }

  async setTrack(kind: Kind, track: MediaStreamTrack | null) {
    this.options.tracks[kind] = track;
    await this.link.setTrack(kind, track);
  }
  close() {
    this.link.close();
    this.socket.close();
  }

  private async receive(event: CallEvent) {
    if (event.from !== this.options.side) return this.link.receive(event);
    if (event.kind !== 'join') return;
    this.close();
    this.options.onState('elsewhere');
  }
}
