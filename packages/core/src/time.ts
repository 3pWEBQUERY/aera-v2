/** Rechnet zwischen einem Zeitpunkt und der Uhr in einer Zeitzone. Tage sind «2026-12-24», Zeiten «18:00». */

export function toLocal(at: Date | string, zone: string): { day: string; time: string } {
  // Schwedisch schreibt Datum und Zeit wie ISO 8601.
  const text = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(at));
  const [day, time] = text.split(' ');
  return { day: day!, time: time! };
}

/** Eine Uhrzeit, die beim Wechsel auf Sommerzeit ausfällt, rückt um die ausgefallene Stunde weiter. */
export function fromLocal(day: string, time: string, zone: string): Date {
  const wanted = Date.parse(`${day}T${time}Z`);
  const offset = (at: number) => {
    const local = toLocal(new Date(at), zone);
    return Date.parse(`${local.day}T${local.time}Z`) - at;
  };
  const near = wanted - offset(wanted);
  return new Date(wanted - offset(near));
}

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 24 * 3600 * 1000).toISOString().slice(0, 10);

/** Tage für das Kalenderblatt eines Monats («2026-12»): ganze Wochen von Montag bis Sonntag. */
export function monthDays(month: string): string[] {
  const first = `${month}-01`;
  const start = addDays(first, -((new Date(first).getUTCDay() + 6) % 7));
  const days: string[] = [];
  for (let day = start; day.slice(0, 7) <= month || days.length % 7; day = addDays(day, 1)) days.push(day);
  return days;
}
export const addMonths = (month: string, count: number) => {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, index! - 1 + count, 1)).toISOString().slice(0, 7);
};
