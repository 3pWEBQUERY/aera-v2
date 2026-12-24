import type { CallSignal } from './calls';

/** Gruppen-Sessions mit Platzlimit (D-8): Grenzen und Meldungen, gemeinsam für API und Web. Fristen wie bei Calls. */

export const SEATS_MIN = 2;
/**
 * Jede Person schickt ihr Bild an jede andere, denn es gibt keinen Dienst, der es verteilt. Mit mehr als vier Personen
 * im Raum überlastet das Geräte, Leitungen und den Vermittler (deploy/vps/README.md).
 */
export const SEATS_MAX = 3;
export const SESSION_MINUTES = [30, 45, 60, 90, 120, 180] as const;
/** So viele anstehende Sessions und Entwürfe hat ein Creator höchstens. */
export const SESSIONS_MAX = 50;
/** So weit im Voraus lässt sich eine Session ansetzen. */
export const SESSION_AHEAD_DAYS = 365;

/** Name des Creators im Video-Raum. Fans tragen dort die Kennung ihres Platzes, nicht jene ihres Kontos. */
export const HOST = 'creator';

/** Eintreffende Meldung im Raum. `session` steht für ein Fenster, `to` für eine Person; ohne `to` gilt sie allen. */
export type GroupEvent = { from: string; name: string; session: string; to: string | null } & (
  | CallSignal
  | { kind: 'join' | 'leave' }
  /** Der Creator bittet um Ruhe. */
  | { kind: 'mute' }
  /** Wer nicht mehr hineindarf. */
  | { kind: 'removed'; person: string }
);
export const groupChannel = (id: string) => `group:${id}`;
