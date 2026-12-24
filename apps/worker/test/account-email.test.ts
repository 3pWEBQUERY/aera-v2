import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendAccountEmail } from '../src/account-email';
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

it('sagt der Person, was ein Admin an ihrem Konto geändert hat', async () => {
  const sent: Mail[] = [];
  const { id } = await db.users.create({ data: { email: 'neu@example.com', locale: 'en' } });
  const send = (data: object) =>
    sendAccountEmail(
      {
        db,
        webOrigin: 'https://aera.example',
        sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
      },
      { id, ...data },
    );
  expect(await send({ change: 'created' })).toBe('sent');
  expect(sent.at(-1)).toMatchObject({ to: 'neu@example.com', subject: 'Your Ovateo account' });
  expect(sent.at(-1)!.text).toContain('https://aera.example/anmelden');

  // Die alte Adresse erfährt davon, aber nicht, welche die neue ist.
  expect(await send({ change: 'email_changed', to: 'alt@example.com' })).toBe('sent');
  expect(sent.at(-1)!.to).toBe('alt@example.com');
  expect(sent.at(-1)!.text).not.toContain('neu@example.com');

  // Ist das Recht inzwischen wieder weg, geht nichts raus.
  expect(await send({ change: 'role' })).toBe('obsolete');
  await db.platform_roles.create({ data: { user_id: id, role: 'admin' } });
  expect(await send({ change: 'role' })).toBe('sent');
  expect(sent.at(-1)!.subject).toBe('You’re now an admin');

  await db.users.update({ where: { id }, data: { status: 'suspended' } });
  expect(await send({ change: 'created' })).toBe('obsolete');
  expect(sent).toHaveLength(3);
});
