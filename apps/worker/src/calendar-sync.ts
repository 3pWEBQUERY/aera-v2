import { BOOKING_AHEAD, type Busy } from '@aera/core/booking';
import { fromLocal } from '@aera/core/time';
import type { Db } from '@aera/db';
import ICAL from 'ical.js';
import { fetchPublic } from './public-fetch';

/** Kalender von Google, Apple oder Outlook sind selten grösser als ein paar hundert Kilobyte. */
const MAX_BYTES = 10 * 1024 * 1024;
const PER_RUN = 10;
const EVERY = '15 minutes';
const DAY = 24 * 3600_000;
/** Schutz vor Regeln, die endlos viele Termine ergeben. */
const MAX_STEPS = 20_000;
const MAX_BUSY = 2000;

const isZone = (zone: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }));
  } catch {
    return false;
  }
};
const two = (n: number) => String(n).padStart(2, '0');

/**
 * Belegte Zeiten aus einer Kalenderdatei, ohne Titel und Orte. Was als «frei» eingetragen oder abgesagt ist, zählt nicht.
 * Ganze Tage und Zeiten ohne Angabe gelten in der Zeitzone des Creators.
 */
export function busyFrom(file: string, zone: string, now = new Date()): Busy[] {
  const from = now.getTime();
  const until = from + (Math.max(...BOOKING_AHEAD) + 2) * DAY;
  const calendar = new ICAL.Component(ICAL.parse(file) as unknown[]);
  if (calendar.name !== 'vcalendar') throw new Error('Das ist kein Kalender');

  const at = (time: ICAL.Time, tzid: string | undefined) => {
    const day = `${time.year}-${two(time.month)}-${two(time.day)}`;
    if (time.isDate) return fromLocal(day, '00:00', zone);
    if (time.zone && time.zone !== ICAL.Timezone.localTimezone) return time.toJSDate();
    return fromLocal(day, `${two(time.hour)}:${two(time.minute)}`, tzid && isZone(tzid) ? tzid : zone);
  };

  const rows = calendar.getAllSubcomponents('vevent');
  /** Einzeln geänderte Termine einer Serie stehen als eigene Zeile da und verweisen auf die Serie. */
  const changed = new Map<string, ICAL.Component[]>();
  for (const row of rows.filter((row) => row.hasProperty('recurrence-id'))) {
    const uid = String(row.getFirstPropertyValue('uid'));
    changed.set(uid, [...(changed.get(uid) ?? []), row]);
  }
  const busy: Busy[] = [];
  let steps = 0;
  const add = (row: ICAL.Component, start: ICAL.Time, end: ICAL.Time) => {
    const free =
      String(row.getFirstPropertyValue('transp')).toUpperCase() === 'TRANSPARENT' ||
      String(row.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED';
    const tzid = row.getFirstProperty('dtstart')?.getFirstParameter('tzid');
    const starts_at = at(start, tzid);
    const ends_at = at(end, tzid);
    if (!free && ends_at > starts_at && ends_at.getTime() > from && starts_at.getTime() < until)
      busy.push({ starts_at, ends_at });
    return starts_at.getTime() < until;
  };
  for (const row of rows) {
    if (row.hasProperty('recurrence-id') || !row.hasProperty('dtstart')) continue;
    const uid = String(row.getFirstPropertyValue('uid'));
    const event = new ICAL.Event(row, { exceptions: changed.get(uid) ?? [] });
    changed.delete(uid);
    if (!event.isRecurring()) {
      add(row, event.startDate, event.endDate);
      continue;
    }
    const series = event.iterator();
    for (let next = series.next(); next && steps < MAX_STEPS; next = series.next()) {
      steps++;
      const { item, startDate, endDate } = event.getOccurrenceDetails(next);
      if (!add(item.component, startDate, endDate)) break;
    }
  }
  // Einladungen zu einem einzelnen Termin einer fremden Serie kommen ohne die Serie.
  for (const row of [...changed.values()].flat()) {
    const event = new ICAL.Event(row);
    add(row, event.startDate, event.endDate);
  }
  return busy.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime()).slice(0, MAX_BUSY);
}

/**
 * Gleicht die Kalender ab, die Creator hinterlegt haben (D-7). Scheitert einer, gelten seine letzten Zeiten weiter, und das
 * Studio zeigt es an.
 */
export async function syncCalendars(
  db: Db,
  report: (err: unknown, creatorId: string) => void,
  load = (url: string) => fetchPublic(url, MAX_BYTES),
) {
  const due = await db.$queryRaw<{ creator_id: string; url: string; zone: string }[]>`
    select s.creator_id, s.calendar_url as url, u.time_zone as zone from booking_settings s
    join creators c on c.id = s.creator_id and c.status <> 'deleted'
    join users u on u.id = c.owner_user_id
    where s.calendar_url is not null
      and (s.calendar_checked_at is null or s.calendar_checked_at < now() - ${EVERY}::interval)
    order by s.calendar_checked_at nulls first limit ${PER_RUN}`;
  await Promise.all(
    due.map(async ({ creator_id, url, zone }) => {
      const now = new Date();
      // Inzwischen kann eine andere Adresse dastehen.
      const where = { creator_id, calendar_url: url };
      try {
        const busy = busyFrom(await load(url), zone, now);
        await db.$transaction(async (tx) => {
          const { count } = await tx.booking_settings.updateMany({
            where,
            data: { calendar_checked_at: now, calendar_synced_at: now },
          });
          if (!count) return;
          await tx.calendar_busy.deleteMany({ where: { creator_id } });
          await tx.calendar_busy.createMany({ data: busy.map((time) => ({ creator_id, ...time })) });
        });
      } catch (err) {
        // Die Adresse ist geheim und gehört nicht ins Log.
        report(new Error(err instanceof Error ? err.message.replaceAll(url, '…') : 'unbekannt'), creator_id);
        await db.booking_settings.updateMany({ where, data: { calendar_checked_at: now } });
      }
    }),
  );
  return due.length;
}
