import type { Locale } from '@/messages';

const TAG = { de: 'de-CH', en: 'en-GB' };

/** «24. Dez. 2026, 18:00» in der Zeitzone des Kontos. Server und Browser schreiben so dasselbe. */
export const postTime = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(at));
export const postDate = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(at));

/** «Do., 24. Dez. 2026, 18:00», wo es auf den Wochentag ankommt. */
export const meetingTime = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(at));

/** «28. Dez.», wo wenig Platz ist. */
export const shortDay = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], { day: 'numeric', month: 'short', timeZone }).format(new Date(at));

/** Tag oder Monat des Kalenders, ausgeschrieben. */
export const dayName = (day: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));
export const monthName = (month: string, locale: Locale) =>
  new Intl.DateTimeFormat(TAG[locale], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01`),
  );
/** Kurze Namen von Montag bis Sonntag. */
export const weekdays = (locale: Locale) =>
  Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(TAG[locale], { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 1 + i)),
    ),
  );
