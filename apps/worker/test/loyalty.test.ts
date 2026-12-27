import { randomUUID } from 'node:crypto';
import { createDb, type Db } from '@aera/db';
import { grantLoyalty, loyaltyStreaks } from '@aera/db/loyalty';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const DAY = 24 * 3600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let tier_id: string;
let month: string;
let year: string;
let post_id: string;
let applied: string[] = [];
let errors: unknown[] = [];
let broken = false;

const payments = {
  createCoupon: async ({ percent, months }: { percent: number; months: number }) => `${percent}/${months}`,
  applyCoupon: async (id: string, coupon: string) => {
    if (broken) throw new Error('Stripe fehlt');
    applied.push(`${id}: ${coupon}`);
  },
};
const run = () => grantLoyalty(db, payments, (err) => errors.push(err));

/** Mitglied seit so vielen Tagen. */
async function member(days: number, more: object = {}) {
  const user = await db.users.create({ data: { email: `${randomUUID()}@example.com`, display_name: 'Lea' } });
  const row = await db.subscriptions.create({
    data: {
      creator_id,
      user_id: user.id,
      tier_id,
      price_id: month,
      currency: 'CHF',
      status: 'active',
      stripe_subscription_id: `sub_${randomUUID()}`,
      created_at: ago(days),
      current_period_start: ago(5),
      current_period_end: ago(-20),
      ...more,
    },
  });
  return { ...row, stripe: row.stripe_subscription_id! };
}
const rule = (data: object) =>
  db.loyalty_rules.create({ data: { creator_id, months: 3, reward: 'badge', ...data } });
const discount = { reward: 'discount', percent_off: 2000, duration_months: 2 };
const granted = async (rule_id: string) =>
  (await db.loyalty_grants.findMany({ where: { rule_id } })).map((row) => row.user_id).sort();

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
      creator_features: { create: { feature: 'inbox', enabled: true } },
    },
  }));
  ({ id: tier_id } = await db.tiers.create({
    data: { creator_id, name: 'Backstage', rank: 1, status: 'published' },
  }));
  const price = (billing_interval: string, amount_minor: number) =>
    db.prices.create({ data: { creator_id, tier_id, currency: 'CHF', billing_interval, amount_minor } });
  [{ id: month }, { id: year }] = [await price('month', 1000), await price('year', 10_000)];
  ({ id: post_id } = await db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Bonus',
      slug: 'bonus',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'purchase' } },
    },
  }));
}, 60_000);
beforeEach(async () => {
  [applied, errors, broken] = [[], [], false];
  await db.loyalty_rules.deleteMany();
  await db.offers.deleteMany();
  await db.entitlements.deleteMany();
  await db.subscription_events.deleteMany();
  await db.subscriptions.deleteMany();
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schaltet einen Beitrag frei und schreibt dazu, je Person einmal', async () => {
  const { id } = await rule({ reward: 'post', post_id, message: 'Danke, {name}!' });
  const lea = await member(100);
  for (const more of [
    { created_at: ago(80) },
    { status: 'past_due' },
    { status: 'canceled', ended_at: ago(1) },
  ])
    await member(100, more);
  const notices = await run();
  expect(errors).toEqual([]);
  expect(await granted(id)).toEqual([lea.user_id]);
  expect(await run()).toEqual([]);
  expect(notices).toHaveLength(1);
  const message = await db.messages.findUniqueOrThrow({ where: { id: notices[0]!.message_id } });
  expect(message).toMatchObject({ body: 'Danke, Lea!', automatic: true });
  expect(await db.entitlements.findMany()).toMatchObject([
    {
      user_id: lea.user_id,
      resource_type: 'post',
      resource_id: post_id,
      source_type: 'loyalty',
      ends_at: null,
    },
  ]);
  const [{ open }] = await db.$queryRaw<[{ open: boolean }]>`
    select can_access(${lea.user_id}::uuid, 'post', ${post_id}::uuid) as open`;
  expect(open).toBe(true);
  expect(errors).toEqual([]);
});

it('zählt Pausen nicht mit', async () => {
  const { id } = await rule({ badge: 'Treu' });
  const paused = async (days: number, from: number, to: number) => {
    const row = await member(days);
    for (const [type, at] of [
      ['paused', from],
      ['resumed', to],
    ] as const)
      await db.subscription_events.create({
        data: { creator_id, subscription_id: row.id, type, occurred_at: ago(at) },
      });
    return row.user_id;
  };
  const short = await paused(110, 60, 30);
  const long = await paused(130, 60, 30);
  expect(await loyaltyStreaks(db, short)).toMatchObject([{ months: 2, paused: false }]);
  expect(await loyaltyStreaks(db, long)).toMatchObject([{ months: 3, paused: false }]);
  await run();
  expect(await granted(id)).toEqual([long]);
});

it('gibt den Rabatt erst, wenn er etwas bringt', async () => {
  const { id } = await rule(discount);
  const lea = await member(100);
  const yearly = await member(100, { price_id: year });
  await member(100, { cancel_at_period_end: true });
  const busy = await member(100);
  const running = await db.offers.create({
    data: {
      creator_id,
      user_id: busy.user_id,
      kind: 'retention',
      percent_off: 1000,
      duration_months: 3,
      redeemed_subscription_id: busy.id,
      redeemed_at: ago(10),
    },
  });
  await run();
  expect(applied).toEqual([`${lea.stripe}: 20/2`]);
  expect(await db.offers.findFirst({ where: { kind: 'loyalty' } })).toMatchObject({
    user_id: lea.user_id,
    redeemed_subscription_id: lea.id,
    stripe_coupon_id: '20/2',
  });
  // Später passt es auch für die anderen.
  await db.offers.update({ where: { id: running.id }, data: { ended_at: new Date() } });
  await db.subscriptions.update({ where: { id: yearly.id }, data: { price_id: month } });
  await run();
  expect(await granted(id)).toEqual([lea.user_id, yearly.user_id, busy.user_id].sort());
});

it('gibt zwei Rabatte nacheinander, nie zusammen', async () => {
  await rule(discount);
  await rule({ ...discount, months: 2, percent_off: 1000 });
  const lea = await member(100);
  await run();
  await run();
  expect(applied).toEqual([`${lea.stripe}: 10/2`]);
});

it('versucht es nochmals, wenn Stripe nicht antwortet', async () => {
  const { id } = await rule({ ...discount, message: 'Danke!' });
  await member(100);
  broken = true;
  expect(await run()).toEqual([]);
  expect(errors).toHaveLength(1);
  expect([await granted(id), await db.offers.count()]).toEqual([[], 0]);
  broken = false;
  expect(await run()).toHaveLength(1);
  expect(applied).toHaveLength(1);
});
