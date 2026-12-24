import { createDb, type Db } from '@aera/db';
import { busyTimes, callSlots } from '@aera/db/bookings';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { busyFrom, syncCalendars } from '../src/calendar-sync';
import { fetchPublic, isPublicAddress } from '../src/public-fetch';

const now = new Date('2026-07-01T00:00:00Z');
const zone = 'Europe/Zurich';
const file = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VTIMEZONE',
    'TZID:W. Europe Standard Time',
    'BEGIN:STANDARD',
    'DTSTART:16010101T030000',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10',
    'END:STANDARD',
    'BEGIN:DAYLIGHT',
    'DTSTART:16010101T020000',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3',
    'END:DAYLIGHT',
    'END:VTIMEZONE',
    ...events.flatMap((event) => ['BEGIN:VEVENT', ...event.trim().split(/\n\s*/), 'END:VEVENT']),
    'END:VCALENDAR',
  ].join('\r\n');
const times = (...events: string[]) =>
  busyFrom(file(...events), zone, now).map(({ starts_at, ends_at }) =>
    [starts_at, ends_at].map((at) => at.toISOString().slice(5, 16)).join(' bis '),
  );

describe('Kalender lesen', () => {
  it('rechnet Zeitzonen, ganze Tage und Zeiten ohne Angabe um', () => {
    expect(times('UID:a\nDTSTART:20260706T080000Z\nDTEND:20260706T090000Z')).toEqual([
      '07-06T08:00 bis 07-06T09:00',
    ]);
    expect(times('UID:b\nDTSTART;TZID=W. Europe Standard Time:20260706T100000\nDURATION:PT30M')).toEqual([
      '07-06T08:00 bis 07-06T08:30',
    ]);
    // Ohne Beschreibung der Zeitzone in der Datei.
    expect(
      times(
        'UID:c\nDTSTART;TZID=America/New_York:20260706T100000\nDTEND;TZID=America/New_York:20260706T110000',
      ),
    ).toEqual(['07-06T14:00 bis 07-06T15:00']);
    expect(times('UID:d\nDTSTART:20260706T100000\nDTEND:20260706T110000')).toEqual([
      '07-06T08:00 bis 07-06T09:00',
    ]);
    expect(times('UID:e\nDTSTART;VALUE=DATE:20260706\nDTEND;VALUE=DATE:20260708')).toEqual([
      '07-05T22:00 bis 07-07T22:00',
    ]);
  });

  it('löst Serien auf, samt Ausnahmen und verschobenen Terminen', () => {
    expect(
      times(
        `UID:a
         DTSTART:20250707T080000Z
         DTEND:20250707T090000Z
         RRULE:FREQ=WEEKLY;UNTIL=20260727T080000Z
         EXDATE:20260713T080000Z`,
        `UID:a
         RECURRENCE-ID:20260720T080000Z
         DTSTART:20260721T120000Z
         DTEND:20260721T130000Z`,
      ),
    ).toEqual(['07-06T08:00 bis 07-06T09:00', '07-21T12:00 bis 07-21T13:00', '07-27T08:00 bis 07-27T09:00']);
  });

  it('übergeht freie, abgesagte und vergangene Termine und hört bei endlosen Serien auf', () => {
    const at = 'DTSTART:20260706T080000Z\nDTEND:20260706T090000Z';
    expect(times(`UID:a\n${at}\nTRANSP:TRANSPARENT`, `UID:b\n${at}\nSTATUS:CANCELLED`)).toEqual([]);
    expect(times('UID:c\nDTSTART:20260601T080000Z\nDTEND:20260601T090000Z')).toEqual([]);
    const endless = times('UID:d\nDTSTART:20260701T080000Z\nDTEND:20260701T090000Z\nRRULE:FREQ=DAILY');
    expect(endless).toHaveLength(92);
    expect(
      times('UID:e\nDTSTART:20260701T080000Z\nDTEND:20260701T080001Z\nRRULE:FREQ=SECONDLY'),
    ).toHaveLength(2000);
    expect(() => busyFrom('<html>Anmelden</html>', zone, now)).toThrow();
  });
});

describe('Adresse des Kalenders', () => {
  it('führt nie ins eigene Netz', async () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.17.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      '::ffff:127.0.0.1',
      'fe80::1',
      'fd00::1',
      '2002:7f00:1::',
    ])
      expect(isPublicAddress(address), address).toBe(false);
    for (const address of ['142.250.1.1', '2a00:1450:4001::1'])
      expect(isPublicAddress(address), address).toBe(true);
    for (const url of [
      'https://127.0.0.1/',
      'https://[::1]/',
      'http://example.com/',
      'https://example.com:22/',
    ])
      await expect(fetchPublic(url, 10)).rejects.toThrow('nicht erlaubt');
    await expect(fetchPublic('https://localhost/', 10)).rejects.toThrow('öffentlichen Netz');
  });
});

describe('Abgleich', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let db: Db;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = createDb(database.url);
  }, 60_000);
  afterAll(async () => {
    await db?.$disconnect();
    await database?.drop();
  });

  it('sperrt belegte Zeiten und behält sie, wenn der Kalender einmal nicht antwortet', async () => {
    const owner = await db.users.create({ data: { email: 'mira@example.com', time_zone: 'UTC' } });
    const { id } = await db.creators.create({
      data: { owner_user_id: owner.id, handle: 'mira', name: 'Mira Vale', status: 'published' },
    });
    const url = 'https://calendar.example/geheim.ics';
    await db.booking_settings.create({
      data: {
        creator_id: id,
        gap_minutes: 0,
        calendar_url: url,
        availability_rules: {
          create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from_time: '09:00', to_time: '10:00' })),
        },
      },
    });
    const [first, second] = await callSlots(db, id, 60);
    const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const calendar = file(
      `UID:a\nDTSTART:${stamp(first!)}\nDTEND:${stamp(new Date(first!.getTime() + 1800_000))}\nSUMMARY:Arzt`,
    );
    const errors: string[] = [];
    const sync = (load: (url: string) => Promise<string>) =>
      syncCalendars(db, (err) => errors.push(String(err)), load);
    expect(await sync(async () => calendar)).toBe(1);
    expect((await callSlots(db, id, 60))[0]).toEqual(second);
    // Erst nach einer Viertelstunde wieder.
    expect(await sync(async () => calendar)).toBe(0);

    const checked = new Date(Date.now() - 3600_000);
    await db.booking_settings.update({ where: { creator_id: id }, data: { calendar_checked_at: checked } });
    await sync(async (address) => {
      throw new Error(`Antwort 404 von ${address}`);
    });
    expect(errors).toEqual(['Error: Antwort 404 von …']);
    expect(await busyTimes(db, id)).toHaveLength(1);
    const row = await db.booking_settings.findUniqueOrThrow({ where: { creator_id: id } });
    expect(row.calendar_checked_at! > row.calendar_synced_at!).toBe(true);
  });
});
