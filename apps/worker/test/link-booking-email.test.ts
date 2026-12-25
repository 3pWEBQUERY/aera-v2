import { randomUUID } from 'node:crypto';
import { calendarFile } from '@aera/core/calendar';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendLinkBookingEmail } from '../src/link-booking-email';
import type { Mail } from '../src/mailer';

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

it('meldet einen Termin beiden Seiten in ihrer Zeitzone und Sprache', async () => {
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
  };
  const owner = await db.users.create({ data: { email: 'mira@example.com' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  });
  const { id } = await db.link_bookings.create({
    data: {
      creator_id,
      title: 'Kennenlernen',
      place: 'https://meet.example/mira',
      name: 'Lea',
      email: 'lea@example.com',
      message: 'Bis bald',
      starts_at: new Date('2027-01-12T13:00:00Z'),
      ends_at: new Date('2027-01-12T13:30:00Z'),
      time_zone: 'America/New_York',
      locale: 'en',
    },
  });
  const send = (to: string, event: string) => sendLinkBookingEmail(deps, { id, to, event });
  expect(await send('visitor', 'booked')).toBe('sent');
  expect(await send('creator', 'booked')).toBe('sent');
  expect(await send('visitor', 'canceled')).toBe('obsolete');
  const [visitor, creator] = sent;
  expect(visitor).toMatchObject({ to: 'lea@example.com', subject: 'Your appointment with Mira Vale' });
  expect(visitor!.text).toContain('12 January 2027');
  expect(visitor!.text).toContain('08:00');
  expect(visitor!.text).toContain('https://meet.example/mira');
  expect(visitor!.text).not.toContain('Bis bald');
  const token = visitor!.text.match(/\/termin#(\S+)/)![1]!;
  expect(await db.link_bookings.count({ where: { cancel_token_hash: hashToken(token) } })).toBe(1);
  expect(creator).toMatchObject({
    to: 'mira@example.com',
    replyTo: 'lea@example.com',
    subject: 'Neuer Termin mit Lea',
  });
  expect(creator!.text).toContain('14:00');
  expect(creator!.text).toContain('Bis bald');
  expect(creator!.attachments![0]!.content).toContain('DTSTART:20270112T130000Z');

  await db.link_bookings.update({
    where: { id },
    data: { canceled_at: new Date(), canceled_by: 'creator' },
  });
  expect(await send('visitor', 'canceled')).toBe('sent');
  expect(sent[2]).toMatchObject({ subject: 'Mira Vale canceled your appointment' });
  expect(sent[2]!.attachments).toBeUndefined();
  await db.users.update({ where: { id: owner.id }, data: { locale: 'nl' } });
  await db.link_bookings.update({
    where: { id },
    data: { locale: 'fr', canceled_at: null, canceled_by: null },
  });
  expect(await send('visitor', 'booked')).toBe('sent');
  expect(await send('creator', 'booked')).toBe('sent');
  expect(sent[3]!.subject).toBe('Votre rendez-vous avec Mira Vale');
  expect(sent[3]!.text).toContain('12 janvier 2027');
  expect(sent[3]!.html).toContain('Voir ou annuler le rendez-vous');
  expect(sent[3]!.attachments![0]!.filename).toBe('rendez-vous.ics');
  expect(sent[4]!.subject).toBe('Nieuwe afspraak met Lea');
  expect(sent[4]!.text).toContain('12 januari 2027');
  expect(sent[4]!.attachments![0]!.filename).toBe('afspraak.ics');
});

it('baut gültige Kalenderzeilen', () => {
  const file = calendarFile({
    id: 'x',
    title: `Ü; ${'ü'.repeat(100)}`,
    place: 'Bern, Bahnhof\nGleis 1',
    from: new Date(0),
    to: new Date(60_000),
  });
  for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(file).toContain('LOCATION:Bern\\, Bahnhof\\nGleis 1');
  expect(file.replace(/\r\n /g, '')).toContain(`SUMMARY:Ü\\; ${'ü'.repeat(100)}`);
});
