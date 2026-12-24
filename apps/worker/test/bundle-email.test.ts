import { randomUUID } from 'node:crypto';
import type { BundleEmailJob } from '@aera/core/queues';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendBundleEmail } from '../src/bundle-email';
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

it('schreibt jeder Seite eines gemeinsamen Bundles, was die andere entschieden hat', async () => {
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
  const { bundle_partners } = await db.bundles.create({
    data: {
      creator_id: mira.id,
      name: 'Studio-Paket',
      slug: 'paket',
      bundle_partners: { create: { partner_id: jon.id, share_bps: 4250, invited_by: mira.owner_user_id } },
    },
    include: { bundle_partners: true },
  });
  const { id } = bundle_partners[0]!;
  const send = (event: BundleEmailJob['event']) => sendBundleEmail(deps, { id, event });
  const change = (data: object) => db.bundle_partners.update({ where: { id }, data });
  expect(await send('invited')).toBe('sent');
  expect(sent[0]).toMatchObject({ to: 'jon@example.com', subject: 'Mira wants to sell a bundle with you' });
  expect(sent[0]!.text).toContain('You get 42.5 % of every sale');
  expect(sent[0]!.text).toContain('/anmelden?weiter=/studio/kooperationen');
  await send('changed');
  expect(await send('accepted')).toBe('obsolete');
  await change({ status: 'active', accepted_at: new Date() });
  await send('accepted');
  expect(sent[2]).toMatchObject({ to: 'mira@example.com', subject: 'Jon macht bei deinem Bundle mit' });
  expect(sent[2]!.text).toContain('/anmelden?weiter=/studio/angebote');
  await change({ status: 'declined', ended_at: new Date() });
  await send('declined');
  await change({ status: 'ended' });
  await send('ended_by_partner');
  await send('ended_by_creator');
  expect(sent.slice(3).map(({ to }) => to)).toEqual([
    'mira@example.com',
    'mira@example.com',
    'jon@example.com',
  ]);
  await db.creators.update({ where: { id: mira.id }, data: { status: 'deleted' } });
  expect(await send('ended_by_creator')).toBe('obsolete');
});
