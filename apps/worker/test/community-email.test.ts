import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { sendCommunityEmail } from '../src/community-email';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let forum_id: string;
let thread_id: string;
let mira: string;
let lea: string;
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
const send = (id: string) => sendCommunityEmail(deps(), { id });
const answer = (user_id = mira, more: object = {}, id: string = randomUUID()) =>
  db.forum_comments.create({
    data: {
      id,
      path: [id],
      creator_id,
      forum_id,
      thread_id,
      user_id,
      blocks: [
        {
          kind: 'paragraph',
          content: { text: 'Butter <kalt> Mörder', styles: [{ type: 'spoiler', from: 14, to: 20 }] },
        },
      ],
      ...more,
    },
  });
const notice = async (kind: string, comment_id: string, user_id = lea) =>
  (
    await db.community_notices.create({
      data: { creator_id, user_id, kind, thread_id, comment_id, actor_user_id: mira },
    })
  ).id;

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: mira } = await db.users.create({ data: { email: 'mira@example.com' } }));
  ({ id: lea } = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } }));
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: mira, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
  await db.creator_features.create({ data: { creator_id, feature: 'forum', enabled: true } });
  ({ id: forum_id } = await db.forums.create({ data: { creator_id, name: 'Küche', slug: 'kueche' } }));
  await db.forum_access_rules.create({ data: { creator_id, forum_id, action: 'read', kind: 'public' } });
  ({ id: thread_id } = await db.forum_threads.create({
    data: { creator_id, forum_id, user_id: lea, type: 'text', title: 'Teig reisst', slug: 'teig-reisst' },
  }));
}, 60_000);
beforeEach(async () => {
  sent = [];
  await db.community_notices.deleteMany();
  await db.notification_prefs.deleteMany();
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('fordert nach einer Erstattung keine Antwort auf die weiterhin sichtbare Frage an', async () => {
  const { id: comment_id } = await answer(lea);
  const { id: order_id } = await db.orders.create({
    data: { creator_id, user_id: lea, currency: 'CHF', total_minor: 1000, status: 'paid' },
  });
  await db.forum_paid_questions.create({
    data: { creator_id, order_id, thread_id, comment_id, status: 'open', answer_due_at: new Date() },
  });
  const { id } = await db.community_notices.create({
    data: { creator_id, user_id: mira, kind: 'question', thread_id, comment_id, actor_user_id: lea },
  });
  expect(await send(id)).toBe('sent');
  await db.orders.update({ where: { id: order_id }, data: { status: 'refunded' } });
  await db.forum_paid_questions.update({ where: { order_id }, data: { status: 'refunded' } });
  expect(await send(id)).toBe('obsolete');
  expect(sent).toHaveLength(1);
});

it('führt aus einem Kanal zur Nachricht im Chat', async () => {
  await db.forums.update({ where: { id: forum_id }, data: { kind: 'chat' } });
  const { id } = await answer();
  expect(await send(await notice('reply', id))).toBe('sent');
  expect(sent[0]!.text).toContain(`https://mira.aera.example/chat/kueche?nachricht=${id}`);
  await db.forums.update({ where: { id: forum_id }, data: { kind: 'forum' } });
});

it('meldet eine Antwort mit Link, ohne Verdecktes zu verraten', async () => {
  const { id } = await answer();
  expect(await send(await notice('reply', id))).toBe('sent');
  const [mail] = sent;
  expect(mail).toMatchObject({
    to: 'lea@example.com',
    subject: 'Mira Vale hat in «Teig reisst» geantwortet',
    from_name: 'Mira Vale (Ovateo)',
  });
  expect(mail!.text).toContain(`https://mira.aera.example/forum/kueche/teig-reisst?ast=${id}`);
  expect(mail!.text).toContain('Butter <kalt>');
  expect(mail!.text + mail!.html).not.toContain('Mörder');
  expect(mail!.html).not.toContain('<kalt>');
  expect(await db.email_messages.findFirst({ orderBy: { created_at: 'desc' } })).toMatchObject({
    kind: 'community',
    user_id: lea,
    creator_id,
  });
  // Bis Lea das Thema öffnet, bleibt es bei dieser einen E-Mail. Eine Erwähnung kommt trotzdem.
  expect(await send(await notice('reply', (await answer()).id))).toBe('obsolete');
  expect(await send(await notice('mention', (await answer()).id))).toBe('sent');
  await db.community_notices.updateMany({ data: { read_at: new Date() } });
  expect(await send(await notice('reply', (await answer()).id))).toBe('sent');
});

it('schickt Betreff, Hinweis und Abmeldelink in der Kontosprache und lässt den Beitrag unverändert', async () => {
  const person = await db.users.create({ data: { email: 'jo@example.com', locale: 'pt' } });
  expect(await send(await notice('reply', (await answer()).id, person.id))).toBe('sent');
  expect(sent[0]!.subject).toBe('Mira Vale respondeu em «Teig reisst»');
  expect(sent[0]!.html).toContain('<html lang="pt">');
  expect(sent[0]!.text).toContain('Desativar e-mails do fórum');
  expect(sent[0]!.text).toContain('Butter <kalt>');
});

it('nennt den Grund, wenn die Moderation etwas entfernt', async () => {
  const removed = await answer(lea, { status: 'removed', status_reason: 'Werbung' });
  expect(await send(await notice('removed', removed.id))).toBe('sent');
  expect(sent[0]).toMatchObject({ subject: 'Dein Eintrag bei Mira Vale wurde entfernt' });
  expect(sent[0]!.text).toContain('Begründung: Werbung');
});

it('schickt nichts zu Gelesenem, Gelöschtem, Verschlossenem und Abbestelltem', async () => {
  const visible = (await answer()).id;
  const read = await notice('reply', visible);
  await db.community_notices.update({ where: { id: read }, data: { read_at: new Date() } });
  const deleted = await notice('reply', (await answer(mira, { deleted_at: new Date() })).id);
  const held = await notice('mention', (await answer(mira, { status: 'pending' })).id);
  expect([await send(read), await send(deleted), await send(held)]).toEqual(Array(3).fill('obsolete'));

  const open = await notice('mention', visible);
  await db.forum_access_rules.updateMany({ data: { kind: 'follower' } });
  expect(await send(open)).toBe('obsolete');
  await db.forum_access_rules.updateMany({ data: { kind: 'public' } });
  await db.notification_prefs.create({
    data: { user_id: lea, kind: 'community', email_enabled: false, creator_id },
  });
  expect(await send(open)).toBe('obsolete');
  expect(sent).toEqual([]);
});
