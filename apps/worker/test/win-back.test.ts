import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { queueWinBacks } from '@aera/db/win-back';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendWinBackEmail } from '../src/win-back-email';

const DAY = 24 * 3600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let tier_id: string;
let price_id: string;
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});

const subscribe = (user_id: string, more: object) =>
  db.subscriptions.create({
    data: {
      creator_id,
      user_id,
      tier_id,
      price_id,
      currency: 'CHF',
      status: 'canceled',
      stripe_subscription_id: `sub_${randomUUID()}`,
      created_at: ago(200),
      current_period_start: ago(200),
      ...more,
    },
  });
/** Früheres Mitglied, dessen Zeit vor so vielen Tagen endete. */
async function former(days: number, last = 'succeeded') {
  const user = await db.users.create({ data: { email: `${randomUUID()}@example.com` } });
  const { id } = await subscribe(user.id, { ended_at: ago(days) });
  await db.payments.createMany({
    data: ['succeeded', last, 'failed'].map((status, i) => ({
      creator_id,
      user_id: user.id,
      subscription_id: id,
      status,
      method: 'card',
      currency: 'CHF',
      gross_minor: 1000,
      created_at: ago(190 - i),
    })),
  });
  return { id, user_id: user.id, email: user.email! };
}
/** Wem gerade ein Angebot zusteht, mit dessen Kennung. */
const queued = async () => {
  const ids: string[] = [];
  await queueWinBacks(db, async (id) => ids.push(id));
  const offers = await db.offers.findMany({ where: { id: { in: ids } } });
  return new Map(offers.map((offer) => [offer.won_back_from!, offer]));
};

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  const owner = await db.users.create({ data: { email: 'mira@example.com' } });
  ({ id: creator_id } = await db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle: 'mira',
      name: 'Mira Vale',
      status: 'published',
      creator_features: { create: { feature: 'memberships', enabled: true } },
    },
  }));
  await db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: 'acct_1',
      account_type: 'standard',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  ({ id: tier_id } = await db.tiers.create({
    data: { creator_id, name: 'Backstage', rank: 1, status: 'published' },
  }));
  ({ id: price_id } = await db.prices.create({
    data: { creator_id, tier_id, currency: 'CHF', billing_interval: 'month', amount_minor: 1000 },
  }));
}, 60_000);
beforeEach(async () => {
  sent = [];
  await db.win_back_steps.deleteMany();
  await db.win_back_steps.createMany({
    data: [
      { creator_id, days: 30, percent_off: 2000, duration_months: 3 },
      { creator_id, days: 90, percent_off: 5000, duration_months: 1 },
    ],
  });
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schickt zu jedem festgelegten Zeitpunkt genau ein Angebot', async () => {
  const [lea, noah] = [await former(31), await former(92)];
  // Noch nicht so weit, dazwischen und zu lange her.
  for (const days of [29, 61, 38, 120]) await former(days);
  const offers = await queued();
  expect([...offers.keys()].sort()).toEqual([lea.id, noah.id].sort());
  expect(offers.get(noah.id)).toMatchObject({ percent_off: 5000, duration_months: 1, win_back_days: 90 });
  expect((await queued()).size).toBe(0);

  expect(await sendWinBackEmail(deps(), { id: offers.get(lea.id)!.id })).toBe('sent');
  expect(sent[0]).toMatchObject({
    to: lea.email,
    subject: '20 % Rabatt bei Mira Vale',
    from_name: 'Mira Vale (Ovateo)',
  });
  const token = sent[0]!.text.match(/einladung#(\S+)/)![1]!;
  const offer = await db.offers.findUniqueOrThrow({ where: { token_hash: hashToken(token) } });
  expect(offer.id).toBe(offers.get(lea.id)!.id);
  expect(offer.expires_at!.getTime()).toBeGreaterThan(Date.now() + 13 * DAY);
});

it('lässt aus, wer zurück ist, eine Stufe geschenkt bekam, nie bezahlte, Geld zurückbekam, gesperrt ist oder schon einmal so zurückkam', async () => {
  const back = await former(31);
  await subscribe(back.user_id, { status: 'active', created_at: ago(3) });
  // Geschenkt oder von Hand gegeben: Die Stufe ist offen, ohne dass jemand dafür bezahlt.
  const gifted = await former(31);
  await db.entitlements.create({
    data: {
      creator_id,
      user_id: gifted.user_id,
      resource_type: 'tier',
      resource_id: tier_id,
      source_type: 'gift',
      source_id: randomUUID(),
      ends_at: ago(-20),
    },
  });
  // Nur die Probezeit genutzt.
  const tried = await former(31);
  await db.payments.deleteMany({ where: { subscription_id: tried.id } });
  await former(31, 'refunded');
  await former(31, 'disputed');
  const blocked = await former(31);
  await db.conversations.create({
    data: { creator_id, user_id: blocked.user_id, blocked_at: new Date() },
  });
  const twice = await former(31);
  await db.offers.create({
    data: {
      creator_id,
      user_id: twice.user_id,
      kind: 'win_back',
      percent_off: 2000,
      duration_months: 1,
      won_back_from: twice.id,
      win_back_days: 60,
      redeemed_at: ago(200),
    },
  });
  expect((await queued()).size).toBe(0);
});

it('hält sich an ausgeschaltete Angebote und abbestellte E-Mails', async () => {
  const lea = await former(31);
  await db.creators.update({ where: { id: creator_id }, data: { status: 'draft' } });
  expect((await queued()).size).toBe(0);
  await db.creators.update({ where: { id: creator_id }, data: { status: 'published' } });
  const offer = (await queued()).get(lea.id)!;
  await db.notification_prefs.create({
    data: { user_id: lea.user_id, creator_id, kind: 'offer', email_enabled: false },
  });
  expect(await sendWinBackEmail(deps(), { id: offer.id })).toBe('obsolete');
  expect(sent).toEqual([]);
});

it('versucht es später nochmals, wenn die Warteschlange fehlt', async () => {
  const lea = await former(31);
  await expect(queueWinBacks(db, () => Promise.reject(new Error('Redis fehlt')))).rejects.toThrow();
  expect((await queued()).has(lea.id)).toBe(true);
});
