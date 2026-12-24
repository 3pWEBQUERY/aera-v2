import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { annualOffers, queueAnnualOffers } from '@aera/db/annual';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { sendAnnualEmail } from '../src/annual-email';
import type { Mail } from '../src/mailer';

const DAY = 24 * 3600_000;
const from = (days: number) => new Date(Date.now() + days * DAY);
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let sent: Mail[] = [];
let creator_id: string;
let tier_id: string;
let month: string;
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});

async function member(paid: number, more: object = {}) {
  const user = await db.users.create({
    data: { email: `${randomUUID()}@example.com`, email_verified_at: new Date() },
  });
  const { id } = await db.subscriptions.create({
    data: {
      creator_id,
      user_id: user.id,
      tier_id,
      price_id: month,
      currency: 'CHF',
      status: 'active',
      stripe_subscription_id: `sub_${randomUUID()}`,
      created_at: from(-57),
      current_period_start: from(-27),
      current_period_end: from(3),
      ...more,
    },
  });
  await db.payments.createMany({
    data: Array.from({ length: paid }, () => ({
      creator_id,
      user_id: user.id,
      subscription_id: id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 1000,
      paid_at: new Date(),
    })),
  });
  return { id, user_id: user.id, email: user.email! };
}
const queued = async () => {
  const ids: string[] = [];
  await queueAnnualOffers(db, async (id) => ids.push(id));
  return ids;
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
  ({ id: tier_id } = await db.tiers.create({
    data: { creator_id, name: 'Backstage', rank: 1, status: 'published' },
  }));
  const price = (billing_interval: string, amount_minor: number) =>
    db.prices.create({ data: { creator_id, tier_id, currency: 'CHF', billing_interval, amount_minor } });
  ({ id: month } = await price('month', 1000));
  await price('year', 10_000);
}, 60_000);
beforeEach(() => {
  sent = [];
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('bietet das Jahr nach zwei bezahlten Monaten einmal per E-Mail an', async () => {
  const lea = await member(2);
  await member(1);
  await member(2, { cancel_at_period_end: true });
  await member(3, { current_period_end: from(20) });
  expect(await queued()).toEqual([lea.id]);
  expect(await queued()).toEqual([]);

  expect(await sendAnnualEmail(deps(), { id: lea.id })).toBe('sent');
  expect(sent[0]).toMatchObject({
    to: lea.email,
    subject: 'Jährlich zahlen und CHF\u00a020.00 sparen',
    from_name: 'Mira Vale (Ovateo)',
  });
  expect(sent[0]!.text).toContain('weiter=%2Fmitgliedschaften');
  expect(sent[0]!.text).toMatch(/abmelden#\S+/);
  expect(await db.email_messages.count({ where: { user_id: lea.user_id, kind: 'offer' } })).toBe(1);
});

it('schickt nichts, was abbestellt, ausgeschaltet oder inzwischen erledigt ist', async () => {
  const send = (id: string) => sendAnnualEmail(deps(), { id });
  const noah = await member(2);
  await db.notification_prefs.create({
    data: { user_id: noah.user_id, creator_id, kind: 'offer', email_enabled: false },
  });
  expect(await send(noah.id)).toBe('obsolete');

  const ida = await member(2);
  const offer = await db.offers.create({
    data: {
      creator_id,
      user_id: ida.user_id,
      kind: 'retention',
      percent_off: 2000,
      duration_months: 3,
      redeemed_subscription_id: ida.id,
      redeemed_at: new Date(),
    },
  });
  expect(await send(ida.id)).toBe('obsolete');
  await db.offers.update({ where: { id: offer.id }, data: { ended_at: new Date() } });
  expect((await annualOffers(db, [ida.id])).get(ida.id)).toMatchObject({ saving_minor: 2000 });
  await db.creators.update({ where: { id: creator_id }, data: { annual_offer: false } });
  expect(await send(ida.id)).toBe('obsolete');
  expect(sent).toEqual([]);
});
