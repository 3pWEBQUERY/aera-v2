import { randomUUID } from 'node:crypto';
import type { SplitEmailJob } from '@aera/core/queues';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendSplitEmail } from '../src/split-email';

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

it('hält beide Seiten eines geteilten Umsatzes auf dem Laufenden', async () => {
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
  };
  const creator = async (name: string, locale: string) => {
    const handle = name.toLowerCase();
    const owner = await db.users.create({ data: { email: `${handle}@example.com`, locale } });
    const page = { owner_user_id: owner.id, handle, name, status: 'published' };
    return db.creators.create({ data: page });
  };
  const [mira, jon] = [await creator('Mira', 'de'), await creator('Jon', 'en')];
  const product = await db.products.create({
    data: { creator_id: mira.id, name: 'Beat Tape', slug: 'tape', kind: 'file', status: 'published' },
  });
  const { id } = await db.splits.create({
    data: {
      creator_id: mira.id,
      email: 'jon@example.com',
      scope: 'product',
      product_id: product.id,
      role: 'Mix',
      share_bps: 1250,
      invited_by: mira.owner_user_id,
    },
  });
  const send = (event: SplitEmailJob['event']) => sendSplitEmail(deps, { id, event });
  const change = (data: object) => db.splits.update({ where: { id }, data });
  expect(await send('invited')).toBe('sent');
  expect(sent[0]).toMatchObject({ to: 'jon@example.com', subject: 'Mira wants to share revenue with you' });
  expect(sent[0]!.text).toContain('You’d get 12.5 % of “Beat Tape” (Mix)');
  expect(sent[0]!.text).toContain('https://aera.example/anmelden?weiter=/beteiligungen');

  await change({ status: 'active', recipient_id: jon.id, accepted_at: new Date() });
  expect(await send('invited')).toBe('obsolete');
  expect(await send('accepted')).toBe('sent');
  expect(sent[1]).toMatchObject({ to: 'mira@example.com', subject: 'Jon hat den Anteil angenommen' });
  expect(sent[1]!.text).toContain('/studio/kooperationen');

  await change({ status: 'ended', ended_at: new Date() });
  await send('ended_by_recipient');
  await send('ended_by_creator');
  expect(sent.slice(2).map(({ to }) => to)).toEqual(['mira@example.com', 'jon@example.com']);

  // Wer kein Konto hat, wird mit seiner Adresse genannt; bei der ganzen Seite stehen die Einnahmen da.
  const other = await db.splits.create({
    data: {
      creator_id: mira.id,
      email: 'neu@example.com',
      scope: 'page',
      kinds: ['memberships', 'tips'],
      share_bps: 1000,
      status: 'declined',
      ended_at: new Date(),
      invited_by: mira.owner_user_id,
    },
  });
  await sendSplitEmail(deps, { id: other.id, event: 'declined' });
  expect(sent.at(-1)!.subject).toBe('neu@example.com hat den Anteil abgelehnt');
  expect(sent.at(-1)!.text).toContain('10 % von Mitgliedschaften und Trinkgeld');
});
