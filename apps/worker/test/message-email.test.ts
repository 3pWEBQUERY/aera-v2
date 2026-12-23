import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendMessageEmail } from '../src/message-email';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let mira: string;
let lea: string;
let talk: string;
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
const write = async (data: object = {}) =>
  (
    await db.messages.create({
      data: {
        creator_id,
        conversation_id: talk,
        sender_user_id: mira,
        from_creator: true,
        body: 'Komm <vorbei>',
        ...data,
      },
    })
  ).id;
const notify = async (data?: object) => sendMessageEmail(deps(), { id: await write(data) });
const change = (data: object) => db.conversations.update({ where: { id: talk }, data });

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: mira } = await db.users.create({ data: { email: 'mira@example.com' } }));
  ({ id: lea } = await db.users.create({ data: { email: 'lea@example.com' } }));
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: mira, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
}, 60_000);
beforeEach(async () => {
  sent = [];
  await db.notification_prefs.deleteMany();
  await db.email_messages.deleteMany();
  await db.messages.deleteMany();
  await db.conversations.deleteMany();
  ({ id: talk } = await db.conversations.create({ data: { creator_id, user_id: lea } }));
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('meldet eine ungelesene Nachricht einmal, bis der Fan das Gespräch öffnet', async () => {
  expect(await notify()).toBe('sent');
  expect(await notify()).toBe('obsolete');
  const [mail] = sent;
  expect(mail).toMatchObject({
    to: 'lea@example.com',
    subject: 'Mira Vale hat dir geschrieben',
    from_name: 'Mira Vale (aera)',
  });
  expect(mail!.text).toContain('Komm <vorbei>');
  expect(mail!.text).toContain(`https://aera.example/postfach/${talk}`);
  expect(mail!.html).not.toContain('<vorbei>');
  const token = mail!.text.match(/abmelden#(\S+)/)![1]!;
  expect(
    await db.email_messages.findUnique({ where: { unsubscribe_token_hash: hashToken(token) } }),
  ).toMatchObject({ kind: 'message', user_id: lea, creator_id, status: 'sent' });

  await change({ user_read_at: new Date() });
  expect(await notify({ created_at: new Date(Date.now() + 1000) })).toBe('sent');
  expect(sent).toHaveLength(2);
});

it('schweigt, wenn die Nachricht gelesen, gelöscht, gesperrt oder abbestellt ist', async () => {
  const id = await write();
  await change({ user_read_at: new Date(Date.now() + 1000) });
  expect(await sendMessageEmail(deps(), { id })).toBe('obsolete');
  await change({ user_read_at: null });
  expect(await notify({ deleted_at: new Date() })).toBe('obsolete');
  expect(await notify({ from_creator: false, sender_user_id: lea })).toBe('obsolete');
  await change({ blocked_at: new Date() });
  expect(await notify()).toBe('obsolete');
  await change({ blocked_at: null });
  await db.notification_prefs.create({
    data: { user_id: lea, creator_id, kind: 'message', email_enabled: false },
  });
  expect(await notify()).toBe('obsolete');
  expect(sent).toEqual([]);
});

it('nennt einen Anhang ohne Text, aber weder Namen noch Inhalt', async () => {
  const media = await db.media_assets.create({
    data: {
      creator_id,
      uploaded_by: mira,
      kind: 'file',
      purpose: 'message',
      status: 'ready',
      file_name: 'geheim.pdf',
      mime_type: 'application/pdf',
      size_bytes: 3,
    },
  });
  expect(
    await notify({ body: null, message_attachments: { create: { media_id: media.id, position: 0 } } }),
  ).toBe('sent');
  expect(sent[0]!.text).toContain('Mit Anhang.');
  expect(sent[0]!.text).not.toContain('geheim');
});
