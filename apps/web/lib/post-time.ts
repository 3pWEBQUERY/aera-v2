import type { Locale } from '@/messages';

import { formatLocale } from '@aera/core/translation';

/** «24. Dez. 2026, 18:00» in der Zeitzone des Kontos. Server und Browser schreiben so dasselbe. */
export const postTime = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(formatLocale(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(at));
export const postDate = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(formatLocale(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(at));

const STEPS = [
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 5],
] as const;
/** «Gerade eben», «Vor 3 Tagen», «Gestern». Was älter als ein paar Wochen ist, trägt sein Datum. */
export function timeAgo(at: Date | string, timeZone: string, locale: Locale, now = Date.now()) {
  let past = Math.max(0, now - Date.parse(String(new Date(at)))) / 60_000;
  if (past < 1)
    return {
      de: 'Gerade eben',
      en: 'Just now',
      es: 'Ahora mismo',
      fr: 'À l’instant',
      it: 'Adesso',
      nl: 'Zojuist',
      pt: 'Agora mesmo',
    }[locale];
  for (const [unit, size] of STEPS) {
    if (past < size) {
      const text = new Intl.RelativeTimeFormat(formatLocale(locale), { numeric: 'auto' }).format(
        -Math.floor(past),
        unit,
      );
      return text[0]!.toUpperCase() + text.slice(1);
    }
    past /= size;
  }
  return postDate(at, timeZone, locale);
}

/** «vor 4 Min.», «gestern», nach einer Woche «17. Dez.»: für Zeilen, in denen wenig Platz ist. */
export function shortAgo(at: string, timeZone: string, locale: Locale, now: number) {
  let past = Math.max(0, now - Date.parse(at)) / 60_000;
  const relative = new Intl.RelativeTimeFormat(formatLocale(locale), { numeric: 'auto', style: 'short' });
  if (past < 1) return relative.format(0, 'second');
  for (const [unit, size] of STEPS.slice(0, 3)) {
    if (past < size) return relative.format(-Math.floor(past), unit);
    past /= size;
  }
  return shortDay(at, timeZone, locale);
}

/** «Do., 24. Dez. 2026, 18:00», wo es auf den Wochentag ankommt. */
export const meetingTime = (at: Date | string, timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(formatLocale(locale), {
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
  new Intl.DateTimeFormat(formatLocale(locale), { day: 'numeric', month: 'short', timeZone }).format(
    new Date(at),
  );

/** Tag oder Monat des Kalenders, ausgeschrieben. */
export const dayName = (day: string, locale: Locale) =>
  new Intl.DateTimeFormat(formatLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));
export const monthName = (month: string, locale: Locale) =>
  new Intl.DateTimeFormat(formatLocale(locale), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01`),
  );
/** Kurze Namen von Montag bis Sonntag. */
export const weekdays = (locale: Locale) =>
  Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(formatLocale(locale), { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 1 + i)),
    ),
  );
