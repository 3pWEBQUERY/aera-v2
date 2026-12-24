import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { emailBody, queuePostEmails, sendPostEmail } from '../src/post-email';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let sent: Mail[] = [];
let queued: string[] = [];
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => `${mail.to}-${sent.push(mail)}`,
});
const add = async (ids: string[]) => queued.push(...ids);
const optIn = new Date();

/** Legt eine Person an, die folgt und E-Mails möchte. */
async function fan(name: string, follow: { email_opt_in_at?: null; unfollowed_at?: Date } = {}, user = {}) {
  const { id } = await db.users.create({ data: { email: `${name}@example.com`, ...user } });
  await db.follows.create({ data: { creator_id, user_id: id, email_opt_in_at: optIn, ...follow } });
  return id;
}
let count = 0;
const post = (data: object = {}, kind = 'follower') =>
  db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Neues <Lied>',
      slug: `lied-${++count}`,
      status: 'published',
      published_at: new Date(),
      send_as_email: true,
      ...data,
      post_access_rules: { create: { kind } },
      post_blocks: {
        create: [
          { kind: 'paragraph', content: { text: 'Hallo & willkommen\nzweite Zeile' }, position: 0 },
          { kind: 'paywall_start', content: {}, position: 1 },
          { kind: 'paragraph', content: { text: 'Geheimer Teil' }, position: 2 },
        ],
      },
    },
  });
const to = async (post_id: string) =>
  (await db.email_messages.findMany({ where: { post_id }, orderBy: { to_email: 'asc' } })).map(
    (m) => m.to_email.split('@')[0],
  );

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  const { id: owner_user_id } = await db.users.create({ data: { email: 'mira@example.com' } });
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
}, 60_000);
beforeEach(async () => {
  sent = [];
  queued = [];
  await db.email_messages.deleteMany();
  await db.follows.deleteMany();
  await db.posts.updateMany({ data: { email_sent_at: new Date() } });
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schreibt nur an Follower, die zugestimmt haben und lesen dürfen', async () => {
  const id = `${++count}`;
  await fan(`ja${id}`);
  await fan(`ohne${id}`, { email_opt_in_at: null });
  await fan(`weg${id}`, { unfollowed_at: new Date() });
  await fan(`gesperrt${id}`, {}, { status: 'suspended' });
  await fan(`rueck${id}`);
  await db.email_suppressions.create({ data: { email: `RUECK${id}@example.com`, reason: 'bounce' } });
  const never = await fan(`nie${id}`);
  await db.notification_prefs.create({ data: { user_id: never, kind: 'new_post', email_enabled: false } });
  const only = await fan(`nur${id}`);
  await db.notification_prefs.createMany({
    data: [
      { user_id: only, kind: 'new_post', email_enabled: false },
      { user_id: only, creator_id, kind: 'new_post', email_enabled: true },
    ],
  });
  const live = await post();
  const others = await Promise.all([
    post({ send_as_email: false }),
    post({ status: 'draft', published_at: null }),
    post({ deleted_at: new Date() }),
    post({}, 'purchase'),
  ]);
  await queuePostEmails(db, add);
  expect(await to(live.id)).toEqual([`ja${id}`, `nur${id}`]);
  expect(queued).toHaveLength(2);
  for (const other of others) expect(await to(other.id)).toEqual([]);
  // Jeder Beitrag geht nur einmal hinaus, auch an spätere Follower nicht.
  await fan(`spaet${id}`);
  expect(await queuePostEmails(db, add)).toBe(0);
});

it('holt nach einem Abbruch den Rest nach, ohne jemanden doppelt anzuschreiben', async () => {
  await fan(`abbruch${++count}`);
  const { id } = await post();
  await expect(
    queuePostEmails(db, async () => {
      throw new Error('Redis fehlt');
    }),
  ).rejects.toThrow('Redis');
  expect(await queuePostEmails(db, add)).toBe(1);
  expect(await db.email_messages.count({ where: { post_id: id } })).toBe(1);
  expect(queued).toHaveLength(1);
});

it('wartet, bis die Seite online ist', async () => {
  await db.creators.update({ where: { id: creator_id }, data: { status: 'draft' } });
  await post();
  expect(await queuePostEmails(db, add)).toBe(0);
  await db.creators.update({ where: { id: creator_id }, data: { status: 'published' } });
  expect(await queuePostEmails(db, add)).toBe(1);
});

it('schickt den ganzen Text mit Link zum Beitrag und zum Abmelden', async () => {
  await fan(`en${++count}`, {}, { locale: 'en' });
  const { slug } = await post();
  await queuePostEmails(db, add);
  expect(await sendPostEmail(deps(), { id: queued[0] })).toBe('sent');
  expect(await sendPostEmail(deps(), { id: queued[0] })).toBe('obsolete');
  expect(sent).toHaveLength(1);
  const [mail] = sent;
  expect(mail).toMatchObject({ subject: 'Neues <Lied>', from_name: 'Mira Vale (Ovateo)' });
  expect(mail!.text).toContain('Mira Vale published a new post.');
  expect(mail!.text).toContain('Geheimer Teil');
  expect(mail!.text).toContain(`https://mira.aera.example/beitrag/${slug}`);
  expect(mail!.html).toContain('Hallo &#38; willkommen<br>zweite Zeile');
  expect(mail!.html).not.toContain('<Lied>');
  // Das Logo kommt von der Hauptdomain, auch wenn der Link zur Seite des Creators führt.
  expect(mail!.html).toContain('src="https://aera.example/email/logo-hell.png"');

  const token = mail!.text.match(/abmelden#(\S+)/)![1]!;
  expect(mail!.headers).toEqual({
    'List-Unsubscribe': `<https://aera.example/v1/email-unsubscribe/one-click?token=${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  });
  expect(await db.email_messages.findUniqueOrThrow({ where: { id: queued[0] } })).toMatchObject({
    status: 'sent',
    unsubscribe_token_hash: hashToken(token),
  });
});

it('prüft vor dem Versand noch einmal und behält die Nachricht nach einem Fehler', async () => {
  const left = await fan(`ab${++count}`);
  await post();
  await queuePostEmails(db, add);
  const failing = { ...deps(), sendMail: () => Promise.reject(new Error('Kontingent erreicht')) };
  await expect(sendPostEmail(failing, { id: queued[0] })).rejects.toThrow('Kontingent');
  expect(await db.email_messages.findUniqueOrThrow({ where: { id: queued[0] } })).toMatchObject({
    status: 'queued',
  });
  await db.follows.updateMany({ where: { user_id: left }, data: { email_opt_in_at: null } });
  expect(await sendPostEmail(deps(), { id: queued[0] })).toBe('obsolete');
  expect(sent).toHaveLength(0);
  expect(await db.email_messages.count()).toBe(0);
});

it('überträgt die Formatierung in Text und HTML', () => {
  const { html, text } = emailBody([
    { kind: 'heading', content: { text: 'Bern <1>', level: 2 } },
    {
      kind: 'paragraph',
      content: {
        text: 'Tickets hier und example.com',
        styles: [
          { type: 'bold', from: 0, to: 7 },
          { type: 'link', from: 8, to: 12, href: 'https://a.ch/?x=1&y=2' },
          { type: 'link', from: 17, to: 28, href: 'https://example.com/' },
        ],
      },
    },
    { kind: 'list', content: { text: 'eins\nzwei', ordered: true } },
    { kind: 'quote', content: { text: 'Nochmals!' } },
  ]);
  expect(text).toBe(
    'Bern <1>\n\nTickets hier (https://a.ch/?x=1&y=2) und example.com\n\n1. eins\n2. zwei\n\n> Nochmals!',
  );
  expect(html).toContain('Bern &#60;1&#62;</h2>');
  expect(html).toContain('<strong>Tickets</strong> <a');
  expect(html).toContain('href="https://a.ch/?x=1&#38;y=2"');
  expect(html.match(/<li /g)).toHaveLength(2);
});

it('verschickt Beiträge von Premium nur unter dem Namen des Creators', async () => {
  await fan('noa');
  await post();
  await queuePostEmails(db, add);
  await db.creator_plans.create({
    data: { creator_id, plan_code: 'premium', status: 'active', stripe_subscription_id: 'sub_marke' },
  });
  try {
    await sendPostEmail(deps(), { id: queued[0] });
  } finally {
    await db.creator_plans.deleteMany();
  }
  expect(sent[0]!.from_name).toBe('Mira Vale');
  // Übrig bleiben nur Adressen, keine Marke und kein Logo.
  expect(sent[0]!.html).not.toMatch(/>\s*Ovateo|alt="Ovateo"|\/email\/logo/);
  expect(sent[0]!.html).toContain('mira.aera.example');
});
