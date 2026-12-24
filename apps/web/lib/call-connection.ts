import type { CallEvent, CallSide, CallSignal } from '@aera/core/calls';
import { api } from './api';

/** `waiting`: Die andere Seite ist nicht da. `elsewhere`: Dieselbe Person ist in einem anderen Fenster beigetreten. */
export type CallState = 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'elsewhere';
/** Was die andere Seite gerade schickt. */
export interface PeerMedia {
  camera: boolean;
  microphone: boolean;
}
type Kind = 'audio' | 'video';

/** Genug für ein scharfes Bild zu zweit, ohne ein Handynetz zu überlasten. */
const VIDEO_BITRATE = 1_500_000;
const FIRST_RETRY = 1000;
const LAST_RETRY = 15_000;
const ROOM_CLOSED = 1008;
/** Dieselbe Verbindung behält ihre Nummer in der Beschreibung, auch wenn sie neu verhandelt wird. */
const originOf = (sdp = '') => /^o=\S+ (\S+)/m.exec(sdp)?.[1];

/**
 * Direkte Verbindung zweier Browser (D-7). Der Server reicht nur Meldungen weiter. Der Creator macht immer das Angebot,
 * der Fan antwortet; so kommen sich beide nie in die Quere.
 */
export class CallConnection {
  /** Kennzeichnet dieses Fenster. Auch nach einem Unterbruch bleibt es dasselbe. */
  private readonly session: string = crypto.randomUUID();
  private socket: WebSocket | null = null;
  private retry = FIRST_RETRY;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private peer: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private other: string | null = null;
  /** Der Server meldet die andere Seite als gegangen. */
  private gone = false;
  private candidates: RTCIceCandidateInit[] = [];
  /** Meldungen laufen der Reihe nach, in beide Richtungen. */
  private sending: Promise<unknown> = Promise.resolve();
  private receiving: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(
    private readonly options: {
      callId: string;
      side: CallSide;
      iceServers: RTCIceServer[];
      tracks: Record<Kind, MediaStreamTrack | null>;
      onState: (state: CallState) => void;
      onStream: (stream: MediaStream | null) => void;
      onPeer: (media: PeerMedia) => void;
      onClosed: () => void;
    },
  ) {
    this.connect();
  }

  /** Neue Kamera, neues Mikrofon oder eine Pause. Dafür braucht es keine neue Verbindung. */
  async setTrack(kind: Kind, track: MediaStreamTrack | null) {
    this.options.tracks[kind] = track;
    await this.sender(kind)?.replaceTrack(track);
    this.tell();
  }
  /** Sagt der anderen Seite, ob Kamera und Mikrofon an sind. */
  tell() {
    if (this.channel?.readyState !== 'open') return;
    const { audio, video } = this.options.tracks;
    const media: PeerMedia = { camera: Boolean(video), microphone: Boolean(audio?.enabled) };
    this.channel.send(JSON.stringify(media));
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    if (this.channel?.readyState === 'open') this.channel.send('bye');
    this.drop();
    this.socket?.close();
  }

  private readonly sender = (kind: Kind) =>
    this.peer?.getTransceivers().find(({ receiver }) => receiver.track.kind === kind)?.sender;

  private connect() {
    const { callId } = this.options;
    const origin = location.origin.replace(/^http/, 'ws');
    const socket = new WebSocket(`${origin}/v1/bookings/${callId}/live?session=${this.session}`);
    this.socket = socket;
    socket.onopen = () => (this.retry = FIRST_RETRY);
    socket.onmessage = ({ data }) => {
      const event = JSON.parse(String(data)) as CallEvent;
      this.receiving = this.receiving.then(() => this.receive(event)).catch(console.error);
    };
    socket.onclose = ({ code }) => {
      if (this.closed) return;
      if (code === ROOM_CLOSED) return this.options.onClosed();
      this.timer = setTimeout(() => this.connect(), this.retry * (0.5 + Math.random() / 2));
      this.retry = Math.min(this.retry * 2, LAST_RETRY);
    };
  }

  private send(signal: CallSignal) {
    const { session } = this;
    this.sending = this.sending
      .then(() => api('POST', `/bookings/${this.options.callId}/signals`, { session, ...signal }))
      // Geht eine Meldung verloren, bricht der Aufbau ab, und die Seiten beginnen von vorn.
      .catch(() => {});
  }

  private async receive(event: CallEvent) {
    if (this.closed) return;
    const { side } = this.options;
    if (event.from === side) {
      if (event.kind !== 'join') return;
      this.close();
      return this.options.onState('elsewhere');
    }
    switch (event.kind) {
      case 'join':
        this.send({ kind: 'here' });
        return this.meet(event.session);
      case 'here':
        return this.meet(event.session);
      case 'restart':
        if (side === 'creator' && event.session === this.other) await this.offer(true);
        return;
      case 'leave':
        if (event.session !== this.other) return;
        // Steht die direkte Verbindung noch, war vielleicht nur die Leitung zum Server kurz weg.
        this.gone = true;
        if (this.peer?.connectionState !== 'connected') this.lose();
        return;
      case 'description':
        this.other = event.session;
        return this.describe(event.data);
      case 'candidate':
        if (event.session !== this.other) return;
        if (this.peer?.remoteDescription) await this.peer.addIceCandidate(event.data).catch(() => {});
        else this.candidates.push(event.data);
    }
  }

  /** Die andere Seite ist da. */
  private async meet(session: string) {
    const known = session === this.other;
    this.other = session;
    this.gone = false;
    if (known && this.peer?.connectionState === 'connected') return;
    this.options.onState('connecting');
    if (this.options.side !== 'creator') return;
    this.drop();
    this.open();
    await this.offer();
  }

  private open() {
    const { iceServers, side, tracks } = this.options;
    // Mit Vermittler läuft alles über ihn: So erfährt niemand die IP-Adresse der anderen Seite.
    const peer = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: iceServers.length ? 'relay' : 'all',
    });
    const stream = new MediaStream();
    this.peer = peer;
    this.candidates = [];
    if (side === 'creator')
      for (const kind of ['audio', 'video'] as const)
        peer.addTransceiver(tracks[kind] ?? kind, { direction: 'sendrecv' });
    // Die Nummer steht auf beiden Seiten fest, darum braucht es dafür kein Aushandeln.
    const channel = peer.createDataChannel('stand', { negotiated: true, id: 0 });
    this.channel = channel;
    channel.onopen = () => this.tell();
    channel.onmessage = ({ data }) => {
      if (peer !== this.peer) return;
      if (data === 'bye') return this.lose();
      const { camera, microphone } = JSON.parse(String(data)) as PeerMedia;
      this.options.onPeer({ camera: camera === true, microphone: microphone === true });
    };
    peer.ontrack = ({ track }) => {
      stream.addTrack(track);
      this.options.onStream(stream);
    };
    peer.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate || peer !== this.peer) return;
      const { sdpMid, sdpMLineIndex } = candidate;
      this.send({ kind: 'candidate', data: { candidate: candidate.candidate, sdpMid, sdpMLineIndex } });
    };
    peer.onconnectionstatechange = () => {
      if (peer !== this.peer) return;
      const { connectionState } = peer;
      if (connectionState === 'connected') this.options.onState('connected');
      if (connectionState !== 'disconnected' && connectionState !== 'failed') return;
      if (this.gone) return this.lose();
      this.options.onState('reconnecting');
      if (connectionState === 'failed') this.restart();
    };
    return peer;
  }

  /** Sucht einen neuen Weg, etwa nach dem Wechsel vom WLAN ins Handynetz. */
  private restart() {
    if (this.options.side === 'creator') void this.offer(true).catch(console.error);
    else this.send({ kind: 'restart' });
  }

  private async offer(iceRestart = false) {
    const { peer } = this;
    if (!peer) return;
    await peer.setLocalDescription(await peer.createOffer({ iceRestart }));
    this.sendDescription(peer);
  }
  private sendDescription(peer: RTCPeerConnection) {
    const { type, sdp } = peer.localDescription!;
    if (type === 'offer' || type === 'answer') this.send({ kind: 'description', data: { type, sdp } });
  }

  private async describe(description: { type: 'offer' | 'answer'; sdp: string }) {
    if (this.options.side === 'creator') {
      if (description.type !== 'answer' || this.peer?.signalingState !== 'have-local-offer') return;
      await this.peer.setRemoteDescription(description);
    } else {
      if (description.type !== 'offer') return;
      let { peer } = this;
      if (!peer || originOf(peer.remoteDescription?.sdp) !== originOf(description.sdp)) {
        this.drop();
        peer = this.open();
        this.options.onState('connecting');
      }
      await peer.setRemoteDescription(description);
      for (const transceiver of peer.getTransceivers()) {
        transceiver.direction = 'sendrecv';
        await transceiver.sender.replaceTrack(this.options.tracks[transceiver.receiver.track.kind as Kind]);
      }
      await peer.setLocalDescription(await peer.createAnswer());
      this.sendDescription(peer);
    }
    const { peer } = this;
    if (!peer) return;
    for (const candidate of this.candidates.splice(0)) await peer.addIceCandidate(candidate).catch(() => {});
    const video = this.sender('video');
    const parameters = video?.getParameters();
    if (parameters?.encodings?.[0]) {
      parameters.encodings[0].maxBitrate = VIDEO_BITRATE;
      await video!.setParameters(parameters).catch(() => {});
    }
  }

  private lose() {
    this.other = null;
    this.gone = false;
    this.drop();
    this.options.onState('waiting');
  }
  private drop() {
    const { peer } = this;
    this.peer = null;
    this.channel = null;
    this.candidates = [];
    if (!peer) return;
    peer.close();
    this.options.onStream(null);
  }
}
