import type { CallSignal } from '@aera/core/calls';

/** `waiting`: Die andere Person ist nicht da. */
export type LinkState = 'waiting' | 'connecting' | 'connected' | 'reconnecting';
/** Was die andere Person gerade schickt. */
export interface PeerMedia {
  camera: boolean;
  microphone: boolean;
  /** Statt der Kamera ist der Bildschirm zu sehen. */
  screen: boolean;
}
export type Kind = 'audio' | 'video';
type Signal = { session: string } & (CallSignal | { kind: 'join' | 'leave' });
export interface LinkOptions {
  /** Genau eine der beiden Personen macht das Angebot; so kommen sie sich nie in die Quere. */
  offers: boolean;
  iceServers: RTCIceServer[];
  /** Fasst sich beim Vermittler kurz: den Weg über TCP erst, wenn es über UDP nicht geht. */
  sparing?: boolean;
  tracks: Record<Kind, MediaStreamTrack | null>;
  /** Der Bildschirm statt der Kamera. */
  screen?: () => boolean;
  /** Bits je Sekunde für das Bild. */
  bitrate: () => number;
  /** Teilt Breite und Höhe des Bildes der Kamera. */
  shrink?: number;
  send: (signal: CallSignal) => void;
  onState: (state: LinkState) => void;
  onStream: (stream: MediaStream | null) => void;
  onPeer: (media: PeerMedia) => void;
}

/** Dieselbe Verbindung behält ihre Nummer in der Beschreibung, auch wenn sie neu verhandelt wird. */
const originOf = (sdp = '') => /^o=\S+ (\S+)/m.exec(sdp)?.[1];
const overUdp = (servers: RTCIceServer[]) =>
  servers.map((server) => ({
    ...server,
    urls: [server.urls].flat().filter((url) => !url.endsWith('transport=tcp')),
  }));

/** Direkte Verbindung zu einer anderen Person im Raum, für Calls (D-7) und Gruppen (D-8). */
export class PeerLink {
  private peer: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  /** Fenster der anderen Person. */
  private other: string | null = null;
  /** Der Server meldet die andere Person als gegangen. */
  private gone = false;
  private candidates: RTCIceCandidateInit[] = [];
  private closed = false;

  constructor(private readonly options: LinkOptions) {}

  /** Neue Kamera, neues Mikrofon oder eine Pause. Dafür braucht es keine neue Verbindung. */
  async setTrack(kind: Kind, track: MediaStreamTrack | null) {
    await this.sender(kind)?.replaceTrack(track);
    if (kind === 'video') await this.limit();
    this.tell();
  }
  /** Sagt der anderen Person, was an ist. */
  tell() {
    if (this.channel?.readyState !== 'open') return;
    const { audio, video } = this.options.tracks;
    const media: PeerMedia = {
      camera: Boolean(video),
      microphone: Boolean(audio?.enabled),
      screen: Boolean(this.options.screen?.()),
    };
    this.channel.send(JSON.stringify(media));
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.channel?.readyState === 'open') this.channel.send('bye');
    this.drop();
  }

  private readonly sender = (kind: Kind) =>
    this.peer?.getTransceivers().find(({ receiver }) => receiver.track.kind === kind)?.sender;

  async receive(event: Signal) {
    if (this.closed) return;
    switch (event.kind) {
      case 'join':
        this.options.send({ kind: 'here' });
        return this.meet(event.session);
      case 'here':
        return this.meet(event.session);
      case 'restart':
        if (this.options.offers && event.session === this.other) await this.offer(true);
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
    if (!this.options.offers) return;
    this.drop();
    this.open();
    await this.offer();
  }

  private open() {
    const { iceServers, offers, sparing, tracks } = this.options;
    // Mit Vermittler läuft alles über ihn: So erfährt niemand die IP-Adresse der anderen Seite.
    const peer = new RTCPeerConnection({
      iceServers: sparing ? overUdp(iceServers) : iceServers,
      iceTransportPolicy: iceServers.length ? 'relay' : 'all',
      // Bild, Ton und Stand über einen Weg, sonst belegt jedes davon beim Vermittler einen eigenen.
      bundlePolicy: 'max-bundle',
    });
    const stream = new MediaStream();
    this.peer = peer;
    this.candidates = [];
    if (offers)
      for (const kind of ['audio', 'video'] as const)
        peer.addTransceiver(tracks[kind] ?? kind, { direction: 'sendrecv' });
    // Die Nummer steht auf beiden Seiten fest, darum braucht es dafür kein Aushandeln.
    const channel = peer.createDataChannel('stand', { negotiated: true, id: 0 });
    this.channel = channel;
    channel.onopen = () => this.tell();
    channel.onmessage = ({ data }) => {
      if (peer !== this.peer) return;
      if (data === 'bye') return this.lose();
      const media = JSON.parse(String(data)) as PeerMedia;
      this.options.onPeer({
        camera: media.camera === true,
        microphone: media.microphone === true,
        screen: media.screen === true,
      });
    };
    peer.ontrack = ({ track }) => {
      stream.addTrack(track);
      this.options.onStream(stream);
    };
    peer.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate || peer !== this.peer) return;
      const { sdpMid, sdpMLineIndex } = candidate;
      this.options.send({
        kind: 'candidate',
        data: { candidate: candidate.candidate, sdpMid, sdpMLineIndex },
      });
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
    const { iceServers, sparing, offers } = this.options;
    if (sparing && this.peer) this.peer.setConfiguration({ ...this.peer.getConfiguration(), iceServers });
    if (offers) void this.offer(true).catch(console.error);
    else this.options.send({ kind: 'restart' });
  }

  private async offer(iceRestart = false) {
    const { peer } = this;
    if (!peer) return;
    await peer.setLocalDescription(await peer.createOffer({ iceRestart }));
    this.sendDescription(peer);
  }
  private sendDescription(peer: RTCPeerConnection) {
    const { type, sdp } = peer.localDescription!;
    if (type === 'offer' || type === 'answer')
      this.options.send({ kind: 'description', data: { type, sdp } });
  }

  private async describe(description: { type: 'offer' | 'answer'; sdp: string }) {
    if (this.options.offers) {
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
    await this.limit();
  }
  /** Höchstens so viele Daten, wie Leitung und Vermittler vertragen. */
  private async limit() {
    const { bitrate, shrink = 1, screen } = this.options;
    const video = this.sender('video');
    const parameters = video?.getParameters();
    const encoding = parameters?.encodings?.[0];
    if (!encoding) return;
    encoding.maxBitrate = bitrate();
    // Schrift auf dem Bildschirm soll lesbar bleiben.
    encoding.scaleResolutionDownBy = screen?.() ? 1 : shrink;
    await video!.setParameters(parameters!).catch(() => {});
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
