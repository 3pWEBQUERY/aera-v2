import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendReplyEmail } from '../src/reply-email';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let post_id: string;
let mira: string;
let lea: string;
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
const comment = async (user_id: string, body: string, parent_id?: string) =>
  (await db.comments.create({ data: { creator_id, post_id, user_id, body, parent_id } })).id;
const reply = async (body = 'Morgen <früh>') => comment(mira, body, await comment(lea, 'Wann?'));

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: mira } = await db.users.create({ data: { email: 'mira@example.com' } }));
  ({ id: lea } = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } }));
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: mira, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
  ({ id: post_id } = await db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Nachtfahrt',
      slug: 'nachtfahrt',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'public' } },
    },
  }));
}, 60_000);
beforeEach(async () => {
  sent = [];
  await db.notification_prefs.deleteMany();
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schickt die Antwort mit Link zum Gespräch und zum Abbestellen', async () => {
  expect(await sendReplyEmail(deps(), { id: await reply(), user_id: lea })).toBe('sent');
  const [mail] = sent;
  expect(mail).toMatchObject({
    to: 'lea@example.com',
    subject: 'Mira Vale hat dir geantwortet',
    from_name: 'Mira Vale (Ovateo)',
  });
  expect(mail!.text).toContain('Morgen <früh>');
  expect(mail!.text).toContain('https://mira.aera.example/beitrag/nachtfahrt#kommentare');
  expect(mail!.html).not.toContain('<früh>');
  const token = mail!.text.match(/abmelden#(\S+)/)![1]!;
  expect(
    await db.email_messages.findUnique({ where: { unsubscribe_token_hash: hashToken(token) } }),
  ).toMatchObject({ kind: 'comment_reply', user_id: lea, creator_id, post_id, status: 'sent' });
});

it('schickt nichts, was gelöscht, verborgen oder abbestellt ist', async () => {
  const send = (id: string, user_id = lea) => sendReplyEmail(deps(), { id, user_id });
  const deleted = await reply();
  await db.comments.update({ where: { id: deleted }, data: { deleted_at: new Date() } });
  const hidden = await reply();
  await db.comments.update({ where: { id: hidden }, data: { status: 'hidden' } });
  expect([await send(deleted), await send(hidden), await send(await reply(), mira)]).toEqual(
    Array(3).fill('obsolete'),
  );

  const set = (email_enabled: boolean, creator: string | null) =>
    db.notification_prefs.create({
      data: { user_id: lea, kind: 'comment_reply', email_enabled, creator_id: creator },
    });
  await set(false, null);
  expect(await send(await reply())).toBe('obsolete');
  await set(true, creator_id);
  expect(await send(await reply())).toBe('sent');

  await db.posts.update({ where: { id: post_id }, data: { comments_enabled: false } });
  expect(await send(await reply())).toBe('obsolete');
  await db.posts.update({ where: { id: post_id }, data: { comments_enabled: true } });
  expect(sent).toHaveLength(1);
});
