import { addDays, fromLocal, toLocal } from './time';

/** Freie Termine auf der Link-Seite (S-5). */

export const BOOKING_MINUTES = [15, 30, 45, 60, 90, 120] as const;
export const BOOKING_GAPS = [0, 15, 30, 60] as const;
/** Wie viele Stunden vorher und wie viele Tage voraus sich ein Termin buchen lässt. */
export const BOOKING_NOTICE = [1, 4, 24, 48, 168] as const;
export const BOOKING_AHEAD = [7, 14, 30, 60, 90] as const;
export const BOOKING_DEFAULTS = { minutes: 30, gap: 0, notice: 24, ahead: 30 } as const;
/** Zeitfenster in einer Woche. */
export const HOURS_MAX = 21;
/** Montag ist 1, Sonntag 7. */
export const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7'] as const;

export interface BookingRules {
  minutes?: number;
  gap?: number;
  notice?: number;
  ahead?: number;
  /** Erster und letzter Tag einer Pause. */
  away_from?: string;
  away_until?: string;
  items?: { weekday: string; from: string; to: string }[];
}
export interface Busy {
  starts_at: Date;
  ends_at: Date;
}
const MINUTE = 60_000;
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Alle freien Anfangszeiten. Die Zeitfenster gelten in der Zeitzone des Creators. */
export function freeSlots(rules: BookingRules, zone: string, busy: Busy[], now = new Date()): Date[] {
  const { minutes, gap, notice, ahead } = { ...BOOKING_DEFAULTS, ...rules };
  const { away_from, away_until, items = [] } = rules;
  const earliest = now.getTime() + notice * 60 * MINUTE;
  const today = toLocal(now, zone).day;
  const starts = new Set<number>();
  for (let i = 0; i <= ahead; i++) {
    const day = addDays(today, i);
    if ((away_from || away_until) && day >= (away_from ?? day) && day <= (away_until ?? day)) continue;
    const weekday = String(new Date(day).getUTCDay() || 7);
    for (const { from, to } of items.filter((item) => item.weekday === weekday))
      for (let at = toMinutes(from); at + minutes <= toMinutes(to); at += minutes + gap) {
        const start = fromLocal(day, toTime(at), zone).getTime();
        const taken = busy.some(
          ({ starts_at, ends_at }) =>
            start < ends_at.getTime() + gap * MINUTE &&
            start + (minutes + gap) * MINUTE > starts_at.getTime(),
        );
        if (start >= earliest && !taken) starts.add(start);
      }
  }
  return [...starts].sort((a, b) => a - b).map((start) => new Date(start));
}
