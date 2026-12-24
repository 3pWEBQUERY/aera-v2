import { randomUUID } from 'node:crypto';
import type { GuestPostEmailJob } from '@aera/core/queues';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendGuestPostEmail } from '../src/guest-post-email';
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

it('schreibt beiden Seiten eines Gast-Beitrags, was die andere getan hat', async () => {
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
  };
  const creator = async (name: string, locale: string) => {
    const handle = name.toLowerCase();
    const owner = await db.users.create({ data: { email: `${handle}@example.com`, locale } });
    return db.creators.create({ data: { owner_user_id: owner.id, handle, name, status: 'published' } });
  };
  const [mira, jon] = [await creator('Mira', 'de'), await creator('Jon', 'en')];
  const { id } = await db.guest_posts.create({
    data: {
      creator_id: mira.id,
      guest_id: jon.id,
      share_bps: 4250,
      topic: 'Light <3',
      invited_by: mira.owner_user_id,
    },
  });
  const send = (event: GuestPostEmailJob['event']) => sendGuestPostEmail(deps, { id, event });
  const change = (data: object) => db.guest_posts.update({ where: { id }, data });
  expect(await send('invited')).toBe('sent');
  expect(sent[0]).toMatchObject({ to: 'jon@example.com', subject: 'Mira invited you to write a guest post' });
  expect(sent[0]!.text).toContain('Topic: Light <3 You’ll get 42.5 %');
  expect(sent[0]!.html).not.toContain('<3');
  expect(await send('submitted')).toBe('obsolete');
  const post = await db.posts.create({
    data: { creator_id: mira.id, type: 'text', title: 'Licht', slug: 'licht' },
  });
  await change({ status: 'submitted', submitted_at: new Date(), post_id: post.id });
  await send('submitted');
  expect(sent[1]).toMatchObject({
    to: 'mira@example.com',
    subject: 'Jon hat einen Gast-Beitrag eingereicht',
    text: expect.stringContaining('«Licht»'),
  });
  await change({ status: 'invited', post_id: null, note: 'Bitte kürzer' });
  await send('returned');
  expect(sent[2]).toMatchObject({ to: 'jon@example.com', text: expect.stringContaining('Bitte kürzer') });
  await change({ status: 'declined', ended_at: new Date() });
  await send('declined');
  await change({ status: 'ended' });
  await send('withdrawn');
  expect(sent.slice(3).map(({ to }) => to)).toEqual(['mira@example.com', 'mira@example.com']);
  await db.creators.update({ where: { id: jon.id }, data: { status: 'deleted' } });
  expect(await send('withdrawn')).toBe('obsolete');
});
