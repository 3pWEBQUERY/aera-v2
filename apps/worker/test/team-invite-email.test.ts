import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendTeamInviteEmail } from '../src/team-invite-email';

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

it('lädt ins Team ein, solange die Einladung offen ist', async () => {
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
  };
  const owner = await db.users.create({ data: { email: 'mira@example.com', locale: 'de' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  });
  const invite = (email: string) =>
    db.creator_members.create({
      data: {
        creator_id,
        email,
        roles: ['editorial'],
        invited_by: owner.id,
        invited_at: new Date('2099-01-01T12:00:00Z'),
      },
    });
  const { id } = await invite('neu@example.com');
  expect(await sendTeamInviteEmail(deps, { id })).toBe('sent');
  // Ohne Konto gilt die Sprache der Person, die einlädt, mit Konto die eigene.
  expect(sent[0]).toMatchObject({
    to: 'neu@example.com',
    subject: 'Mira Vale lädt dich ins Team ein',
  });
  expect(sent[0]!.text).toContain('15. Januar 2099');
  expect(sent[0]!.text).toContain('https://aera.example/anmelden?weiter=/team');
  const lea = await db.users.create({ data: { email: 'lea@example.com', locale: 'en' } });
  const known = await invite('lea@example.com');
  expect(await sendTeamInviteEmail(deps, { id: known.id })).toBe('sent');
  expect(sent[1]!.subject).toBe('Mira Vale invited you to their team');

  await db.creator_members.update({
    where: { id: known.id },
    data: { user_id: lea.id, accepted_at: new Date() },
  });
  expect(await sendTeamInviteEmail(deps, { id: known.id })).toBe('obsolete');
  await db.creator_members.update({ where: { id }, data: { invited_at: new Date('2026-01-01T12:00:00Z') } });
  expect(await sendTeamInviteEmail(deps, { id })).toBe('obsolete');
  expect(await sendTeamInviteEmail(deps, { id: randomUUID() })).toBe('obsolete');
  expect(sent).toHaveLength(2);
});
