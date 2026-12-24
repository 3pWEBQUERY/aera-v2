import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { queueLiveNotices } from '@aera/db/channels';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { sendLiveEmail } from '../src/live-email';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let mira: string;
const people: Record<string, string> = {};
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: mira } = await db.users.create({ data: { email: 'mira@example.com' } }));
  ({ id: creator_id } = await db.creators.create({
    data: {
      owner_user_id: mira,
      handle: 'mira',
      name: 'Mira Vale',
      status: 'published',
      creator_features: { create: { feature: 'stream_tools', enabled: true } },
    },
  }));
  for (const name of ['follower', 'still', 'mitglied', 'abbestellt', 'gewesen'])
    people[name] = (await db.users.create({ data: { email: `${name}@example.com` } })).id;
  const follow = (name: string, data = {}) =>
    db.follows.create({ data: { creator_id, user_id: people[name]!, email_opt_in_at: new Date(), ...data } });
  await follow('follower');
  await follow('still', { email_opt_in_at: null });
  await follow('abbestellt');
  await follow('gewesen', { unfollowed_at: new Date() });
  await db.notification_prefs.create({
    data: { user_id: people.abbestellt!, creator_id, kind: 'live', email_enabled: false },
  });
  const tier = await db.tiers.create({ data: { creator_id, name: 'Studio', rank: 0 } });
  await db.entitlements.create({
    data: {
      user_id: people.mitglied!,
      creator_id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
    },
  });
}, 60_000);
beforeEach(async () => {
  sent = [];
  await db.email_messages.deleteMany();
  await db.integration_accounts.deleteMany();
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

const channel = (data: object = {}) =>
  db.integration_accounts.create({
    data: {
      creator_id,
      platform: 'twitch',
      external_id: randomUUID(),
      login: 'mira',
      title: 'Mira',
      chat_command: '!support',
      chat_text: 'x',
      live_started_at: ago(5),
      live_title: 'Wir malen',
      ...data,
    },
  });
async function run() {
  const ids: string[] = [];
  await queueLiveNotices(db, async (batch) => ids.push(...batch));
  return ids;
}

it('schreibt Followern mit Zustimmung und Mitgliedern, einmal je Stream', async () => {
  await channel();
  await channel({ platform: 'kick' });
  const ids = await run();
  expect(ids).toHaveLength(2);
  for (const id of ids) expect(await sendLiveEmail(deps(), { id })).toBe('sent');
  expect(await sendLiveEmail(deps(), { id: ids[0] })).toBe('obsolete');
  expect(sent.map((mail) => mail.to).sort()).toEqual(['follower@example.com', 'mitglied@example.com']);
  expect(sent[0]).toMatchObject({ subject: 'Mira Vale ist jetzt live', from_name: 'Mira Vale (Ovateo)' });
  expect(sent[0]!.text).toContain('Wir malen');
  expect(sent[0]!.text).toContain('Twitch und Kick');
  expect(sent[0]!.text).toContain('https://mira.aera.example');
  const token = sent[0]!.text.match(/abmelden#(\S+)/)![1]!;
  expect(
    await db.email_messages.findUnique({ where: { unsubscribe_token_hash: hashToken(token) } }),
  ).toMatchObject({ kind: 'live', creator_id, status: 'sent' });
  expect(await run()).toEqual([]);
});

it('schweigt bei kurzen Tests, auf Wunsch und wenn der Stream vorbei ist', async () => {
  const { id } = await channel({ live_started_at: ago(1) });
  const change = (data: object) => db.integration_accounts.update({ where: { id }, data });
  expect(await run()).toEqual([]);
  await change({ live_started_at: ago(3), notify_fans: false });
  expect(await run()).toEqual([]);
  await change({ notify_fans: true });
  const ids = await run();
  await change({ live_started_at: null });
  expect(await sendLiveEmail(deps(), { id: ids[0] })).toBe('obsolete');
  await change({ live_started_at: ago(3) });
  expect(await run()).toEqual(ids.slice(1));
  await change({ notified_at: ago(13 * 60) });
  expect((await run()).length).toBeGreaterThan(1);
  expect(sent).toEqual([]);
});
