import { randomUUID } from 'node:crypto';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendDeletionEmail } from '../src/deletion-email';
import type { Mail } from '../src/mailer';
import { exportPersonalData } from '../src/personal-data';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
const sent: Mail[] = [];
const { files, storage } = createMemoryStorage();
const deps = () => ({
  db,
  storage,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schreibt die eigenen Daten in eine Datei, aber keine von anderen', async () => {
  const mira = await db.users.create({ data: { email: 'mira@example.com' } });
  const lea = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } });
  const creator = await db.creators.create({
    data: { owner_user_id: mira.id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  });
  const post = await db.posts.create({
    data: { creator_id: creator.id, type: 'text', title: 'Nachtfahrt', slug: 'n', status: 'draft' },
  });
  await db.follows.create({ data: { creator_id: creator.id, user_id: lea.id } });
  const base = { creator_id: creator.id, post_id: post.id };
  await db.comments.create({ data: { ...base, user_id: lea.id, body: 'Mein Kommentar' } });
  await db.comments.create({ data: { ...base, user_id: mira.id, body: 'Fremder Kommentar' } });
  const forum = await db.forums.create({ data: { creator_id: creator.id, name: 'Küche', slug: 'k' } });
  const thread = { creator_id: creator.id, forum_id: forum.id, type: 'text' };
  await db.forum_threads.create({ data: { ...thread, user_id: lea.id, title: 'Mein Thema', slug: 'a' } });
  await db.forum_threads.create({ data: { ...thread, user_id: mira.id, title: 'Fremdes Thema', slug: 'b' } });
  const chat = await db.forums.create({
    data: { creator_id: creator.id, kind: 'chat', name: 'Allgemein', slug: 'allgemein' },
  });
  const place = { creator_id: creator.id, forum_id: chat.id };
  const { id: thread_id } = await db.forum_threads.create({
    data: { ...place, user_id: mira.id, type: 'chat', title: 'Allgemein', slug: 'chat' },
  });
  const messageId = randomUUID();
  await db.forum_comments.create({
    data: { ...place, id: messageId, thread_id, user_id: mira.id, path: [messageId], search_text: 'Hallo' },
  });
  for (const { id: user_id } of [lea, mira])
    await db.forum_reactions.create({
      data: { comment_id: messageId, user_id, emoji: user_id === lea.id ? '👍' : '🔥' },
    });
  await db.chat_reads.create({ data: { forum_id: chat.id, user_id: lea.id, read_at: new Date() } });
  await db.discord_accounts.create({ data: { user_id: lea.id, discord_user_id: '70001', name: 'lea' } });
  await db.discord_servers.create({
    data: {
      creator_id: creator.id,
      guild_id: '90001',
      name: 'Miras Runde',
      discord_members: { create: { user_id: lea.id, discord_user_id: '70001' } },
    },
  });
  const { id } = await db.export_jobs.create({ data: { requested_by: lea.id, kind: 'personal_data' } });

  expect(await exportPersonalData(deps(), { id })).toBe('ready');
  expect(await exportPersonalData(deps(), { id })).toBe('obsolete');
  const text = files.get(`exports/${id}.json`)!.toString();
  const content = JSON.parse(text);
  expect(content.konto).toMatchObject([{ email: 'lea@example.com', display_name: 'Lea' }]);
  expect(content.gefolgt).toMatchObject([{ creator: 'Mira Vale' }]);
  expect(content.kommentare).toMatchObject([{ body: 'Mein Kommentar', post: 'Nachtfahrt' }]);
  expect(content.forum_themen).toMatchObject([{ title: 'Mein Thema', forum: 'Küche' }]);
  expect(content.community_sperren).toEqual([]);
  expect(content.chat_reaktionen).toMatchObject([{ emoji: '👍' }]);
  expect(content.chat_gelesen).toHaveLength(1);
  expect(content.discord).toMatchObject([{ name: 'lea', kennung: '70001' }]);
  expect(content.discord_server).toMatchObject([{ creator: 'Mira Vale', server: 'Miras Runde' }]);
  expect(text).not.toContain('Fremdes Thema');
  expect(content.bestellungen).toEqual([]);
  expect(content.tarife).toEqual([]);
  expect(text).not.toContain('Fremder Kommentar');
  expect(text).not.toContain('mira@example.com');
  expect(sent.at(-1)).toMatchObject({ to: 'lea@example.com', subject: 'Deine Daten sind bereit' });
  expect(await db.export_jobs.findUnique({ where: { id } })).toMatchObject({ status: 'ready' });
});

it('bestätigt den Antrag auf Löschung mit dem Datum', async () => {
  const user = await db.users.create({ data: { email: 'tom@example.com' } });
  const { id } = await db.deletion_requests.create({
    data: { user_id: user.id, execute_at: new Date(Date.now() + 14 * 86_400_000) },
  });
  expect(await sendDeletionEmail(deps(), { id })).toBe('sent');
  expect(sent.at(-1)!.text).toMatch(/Am \d+\. \S+ \d{4} löschen wir dein Konto/);
  await db.deletion_requests.update({ where: { id }, data: { status: 'canceled' } });
  expect(await sendDeletionEmail(deps(), { id })).toBe('obsolete');
  await db.deletion_requests.update({ where: { id }, data: { status: 'scheduled', by_staff: true } });
  expect(await sendDeletionEmail(deps(), { id })).toBe('sent');
  expect(sent.at(-1)!.text).toMatch(/Das Team von Ovateo löscht dein Konto am \d+/);
});
