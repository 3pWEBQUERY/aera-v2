/** Termine als Kalenderdatei (RFC 5545), als Anhang einer E-Mail oder zum Abonnieren. */

export interface CalendarEvent {
  id: string;
  title: string;
  place: string | null;
  from: Date;
  to: Date;
  canceled?: boolean;
  /** Steigt mit jeder Änderung, damit Kalender den alten Eintrag ersetzen. */
  sequence?: number;
}

const utc = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** Zeilen über 75 Byte werden umbrochen. */
function fold(line: string) {
  const encoder = new TextEncoder();
  let size = 0;
  return [...line]
    .map((char) => {
      const bytes = encoder.encode(char).length;
      size += bytes;
      if (size <= 74) return char;
      size = bytes + 1;
      return `\r\n ${char}`;
    })
    .join('');
}

export function calendarFile(events: CalendarEvent | CalendarEvent[], name?: string) {
  const now = utc(new Date());
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//aera//Termine//DE',
    ...(name ? [`X-WR-CALNAME:${escape(name)}`] : []),
    ...[events]
      .flat()
      .flatMap((event) => [
        'BEGIN:VEVENT',
        `UID:${event.id}@aera`,
        `DTSTAMP:${now}`,
        `DTSTART:${utc(event.from)}`,
        `DTEND:${utc(event.to)}`,
        ...(event.sequence ? [`SEQUENCE:${event.sequence}`] : []),
        ...(event.canceled ? ['STATUS:CANCELLED'] : []),
        `SUMMARY:${escape(event.title)}`,
        ...(event.place ? [`LOCATION:${escape(event.place)}`] : []),
        'END:VEVENT',
      ]),
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}
