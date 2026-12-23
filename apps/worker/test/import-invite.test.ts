import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { giveUpInvite, sendImportInvite } from '../src/import-invite';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let import_id: string;
const sent: Mail[] = [];
const deps = {
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => `${mail.to}-${sent.push(mail)}`,
};
const member = (email: string, data: object = {}) =>
  db.import_members.create({
    data: { creator_id, import_id, email, invite_queued_at: new Date(), ...data },
  });
const send = (id: string, sendMail = deps.sendMail) => sendImportInvite({ ...deps, db, sendMail }, { id });

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  const { id: owner_user_id } = await db.users.create({ data: { email: 'mira@example.com' } });
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
  ({ id: import_id } = await db.imports.create({
    data: { creator_id, source: 'patreon_csv', status: 'ready', discount_percent: 20, discount_months: 3 },
  }));
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schickt den persönlichen Link mit Rabatt genau einmal', async () => {
  const tier = await db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  const source = await db.import_tiers.create({
    data: { creator_id, import_id, external_id: 'fan', name: 'Fan', tier_id: tier.id },
  });
  const { id } = await member('anna@example.com', { import_tier_id: source.id });
  // Ein gescheiterter Versand hinterlässt keinen zweiten Rabatt.
  await expect(send(id, () => Promise.reject(new Error('Kontingent')))).rejects.toThrow('Kontingent');
  expect(await send(id)).toBe('sent');
  expect(await send(id)).toBe('obsolete');
  expect(sent).toHaveLength(1);
  const [mail] = sent;
  expect(mail).toMatchObject({ to: 'anna@example.com', subject: 'Mira Vale zieht um' });
  expect(mail!.text).toContain('«Backstage»');
  expect(mail!.text).toContain('In den ersten 3 Monaten bezahlst du 20 % weniger.');
  const row = await db.import_members.findUniqueOrThrow({ where: { id }, include: { offers: true } });
  expect(row.invite_token_hash).toEqual(hashToken(mail!.text.match(/einladung#(\S+)/)![1]!));
  expect(row.offers).toMatchObject({ percent_off: 2000, duration_months: 3, tier_id: tier.id });
  expect(await db.offers.count()).toBe(1);
  expect(
    await db.email_messages.count({
      where: { unsubscribe_token_hash: hashToken(mail!.text.match(/abmelden#(\S+)/)![1]!) },
    }),
  ).toBe(1);
});

it('schreibt niemandem, der sich abgemeldet hat oder nicht erreichbar ist', async () => {
  await db.email_suppressions.create({ data: { email: 'weg@example.com', reason: 'bounce' } });
  const gone = await member('weg@example.com');
  const left = await member('ab@example.com', { unsubscribed_at: new Date() });
  expect(await send(gone.id)).toBe('suppressed');
  expect(await send(left.id)).toBe('obsolete');
  expect(sent).toHaveLength(1);
  const again = await member('spaeter@example.com');
  await giveUpInvite(db, { id: again.id });
  expect(
    await db.import_members.count({ where: { invited_at: null, invite_queued_at: { not: null } } }),
  ).toBe(0);
});
