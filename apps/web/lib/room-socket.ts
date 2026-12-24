import { api } from './api';

const FIRST_RETRY = 1000;
const LAST_RETRY = 15_000;
const ROOM_CLOSED = 1008;

/** Leitung zum Server für die Meldungen eines Video-Raums. Bricht sie ab, verbindet sie sich neu. */
export class RoomSocket<Event> {
  /** Kennzeichnet dieses Fenster. Auch nach einem Unterbruch bleibt es dasselbe. */
  readonly session: string = crypto.randomUUID();
  private socket: WebSocket | null = null;
  private retry = FIRST_RETRY;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Meldungen laufen der Reihe nach, in beide Richtungen. */
  private sending: Promise<unknown> = Promise.resolve();
  private receiving: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(
    private readonly options: {
      /** Raum in der API, etwa «/bookings/<id>». */
      path: string;
      onEvent: (event: Event) => Promise<unknown> | void;
      onClosed: () => void;
    },
  ) {
    this.connect();
  }

  send(body: object) {
    this.sending = this.sending
      .then(() => api('POST', `${this.options.path}/signals`, body))
      // Geht eine Meldung verloren, bricht der Aufbau ab, und die Seiten beginnen von vorn.
      .catch(() => {});
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.socket?.close();
  }

  private connect() {
    const origin = location.origin.replace(/^http/, 'ws');
    const socket = new WebSocket(`${origin}/v1${this.options.path}/live?session=${this.session}`);
    this.socket = socket;
    socket.onopen = () => (this.retry = FIRST_RETRY);
    socket.onmessage = ({ data }) => {
      const event = JSON.parse(String(data)) as Event;
      this.receiving = this.receiving
        .then(() => (this.closed ? undefined : this.options.onEvent(event)))
        .catch(console.error);
    };
    socket.onclose = ({ code }) => {
      if (this.closed) return;
      if (code === ROOM_CLOSED) return this.options.onClosed();
      this.timer = setTimeout(() => this.connect(), this.retry * (0.5 + Math.random() / 2));
      this.retry = Math.min(this.retry * 2, LAST_RETRY);
    };
  }
}
