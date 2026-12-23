import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendLinkRequestEmail } from '../src/link-request-email';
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

it('meldet die erste ungelesene Anfrage, mit Antwort direkt an die Person', async () => {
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
  const ask = async () => {
    const { id } = await db.link_requests.create({
      data: {
        creator_id,
        form_title: 'Booking',
        name: 'Lea <b>',
        email: 'lea@example.com',
        phone: '079 123 45 67',
        message: 'Spielst du bei uns?',
        answers: [{ question: 'Wann?', answer: 'Im Mai' }],
      },
    });
    return sendLinkRequestEmail(deps, { id });
  };
  expect(await ask()).toBe('sent');
  expect(await ask()).toBe('obsolete');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    to: 'mira@example.com',
    replyTo: 'lea@example.com',
    subject: 'Anfrage von Lea <b>',
  });
  for (const text of [
    'Spielst du bei uns?',
    'Wann?\nIm Mai',
    'Telefon: 079 123 45 67',
    '/studio/links?teil=anfragen',
  ])
    expect(sent[0]!.text).toContain(text);
  expect(sent[0]!.html).not.toContain('Lea <b>');

  await db.link_requests.updateMany({ data: { read_at: new Date() } });
  expect(await ask()).toBe('sent');
});
