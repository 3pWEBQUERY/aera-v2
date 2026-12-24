import type { BookingRules } from './booking';

/** Buchbare Video-Calls (D-7): Grenzen und Regeln, gemeinsam für API, Worker und Web. */

export const CALL_TYPES_MAX = 10;
/** So viele Stunden vor dem Beginn darf der Fan noch kostenlos absagen oder verschieben. */
export const CANCEL_HOURS = [2, 12, 24, 48, 72, 168] as const;
export const CALL_DEFAULTS = { gap: 15, notice: 24, ahead: 30, cancel_hours: 24 } as const;
/** So oft verschiebt ein Fan denselben Call von sich aus. */
export const MOVES_MAX = 3;
/** So viele Minuten vorher öffnet der Video-Raum, und so lange bleibt er nachher offen. */
export const ROOM_BEFORE = 10;
export const ROOM_AFTER = 10;
export const TOPIC_MAX = 1000;

const MINUTE = 60_000;
type Moment = Date | string;
const ms = (at: Moment) => new Date(at).getTime();

export interface CallTimes {
  starts_at: Moment;
  ends_at: Moment;
}
/** Bis wann der Fan kostenlos absagt oder verschiebt. Bittet der Creator um eine andere Zeit, geht es bis zum Beginn. */
export const freeUntil = (call: { starts_at: Moment; cancel_hours: number; move_asked_at?: Moment | null }) =>
  new Date(ms(call.starts_at) - (call.move_asked_at ? 0 : call.cancel_hours * 60 * MINUTE));

export const roomTimes = ({ starts_at, ends_at }: CallTimes) => ({
  opens: new Date(ms(starts_at) - ROOM_BEFORE * MINUTE),
  closes: new Date(ms(ends_at) + ROOM_AFTER * MINUTE),
});

/** Kam der Creator spätestens zur Hälfte in den Raum, hat der Call stattgefunden. */
export const wasHeld = (call: CallTimes, joined: Moment | null) =>
  joined !== null && ms(joined) <= (ms(call.starts_at) + ms(call.ends_at)) / 2;

/** Nummer der Fassung im Kalender: Sie steigt mit jeder neuen Zeit, damit der neue Eintrag den alten ersetzt. */
export const calendarSequence = (planned: Date | null) => Math.floor((planned?.getTime() ?? 0) / MINUTE);

/** Zeiten eines Creators für `freeSlots`. */
export type CallRules = Required<Pick<BookingRules, 'gap' | 'notice' | 'ahead' | 'items'>> & BookingRules;

/** Was sich beide Browser über den Server schicken, um die direkte Verbindung aufzubauen (WebRTC). */
export type CallSignal =
  | { kind: 'description'; data: { type: 'offer' | 'answer'; sdp: string } }
  | { kind: 'candidate'; data: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null } }
  /** Bittet die Gegenseite, sich zu melden oder die Verbindung neu aufzubauen. */
  | { kind: 'here' | 'restart' };
export type CallSide = 'creator' | 'fan';
/** Eintreffende Meldung im Raum. `session` steht für ein Fenster, `join` und `leave` kommen vom Server. */
export type CallEvent = { from: CallSide; session: string } & (CallSignal | { kind: 'join' | 'leave' });
export const callChannel = (id: string) => `call:${id}`;
