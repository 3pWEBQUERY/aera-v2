import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creditBalance, usableCredit } from '../src/credits';
import { releaseRewards } from '../src/fan-referrals';
import { createDb, type Db } from '../src/index';
import { abandonCheckout, bookPayment, completeOrder, createOrder, recordPayment } from '../src/purchases';
import { applyRefund, requestRefund } from '../src/refunds';
import { createTestDatabase } from '../src/testing';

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

const DAY = 24 * 3600 * 1000;
const later = (days: number) => new Date(Date.now() + days * DAY);
const user = () => db.users.create({ data: { email: `${randomUUID()}@example.com` } });
const fail = (err: unknown) => {
  throw err;
};

/** Creator mit Programm, einem Beitrag, einer Stufe und einem Fan mit Link. */
async function setup(reward: { reward_kind: string; credit_minor?: number; currency?: string }) {
  const [owner, fan] = [await user(), await user()];
  const { id: creator_id } = await db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle: `c-${randomBytes(5).toString('hex')}`,
      name: 'Mira',
      status: 'published',
      fan_referral_programs: { create: { enabled: true, ...reward } },
    },
  });
  const link = await db.fan_referral_links.create({
    data: { creator_id, user_id: fan.id, code: randomBytes(5).toString('hex') },
  });
  const post = await db.posts.create({
    data: { creator_id, type: 'text', title: 'Lied', slug: randomUUID(), status: 'published' },
  });
  const tier = await db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  const price = await db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'month', amount_minor: 800 },
  });
  const order = (
    userId: string,
    amount: number,
    more: { fanReferralLinkId?: string; credit?: number } = {},
  ) =>
    createOrder(db, {
      creatorId: creator_id,
      userId,
      currency: 'CHF',
      line: { kind: 'post', postId: post.id, amount },
      checkoutTokenHash: new Uint8Array(randomBytes(32)),
      withdrawalWaiverAt: new Date(),
      ...more,
    });
  const join = (user_id: string, data: object = {}) =>
    db.subscriptions.create({
      data: {
        creator_id,
        user_id,
        tier_id: tier.id,
        price_id: price.id,
        currency: 'CHF',
        status: 'active',
        stripe_subscription_id: `sub_${randomUUID()}`,
        current_period_start: new Date(),
        current_period_end: later(20),
        ...data,
      },
    });
  const pay = (userId: string, target: { orderId: string } | { subscriptionId: string }, gross: number) =>
    db.$transaction(async (tx) => {
      const payment = await recordPayment(tx, {
        creatorId: creator_id,
        userId,
        for: target,
        method: 'card',
        currency: 'CHF',
        gross,
        tax: 0,
        chargeId: `ch_${randomUUID()}`,
        paidAt: new Date(),
      });
      await bookPayment(tx, payment.id, { processingFee: 40, settlementCurrency: 'CHF', settlementRate: 1 });
      return payment;
    });
  /** Eine neue Person kauft über den Link. */
  const buy = async (amount: number, buyer?: string) => {
    const userId = buyer ?? (await user()).id;
    const { id } = await order(userId, amount, { fanReferralLinkId: link.id });
    return pay(userId, { orderId: id }, amount);
  };
  const refund = async (paymentId: string) => {
    const { id } = await requestRefund(db, { paymentId, reason: 'requested' });
    return db.$transaction((tx) =>
      applyRefund(tx, id, { stripeId: `re_${randomUUID()}`, status: 'succeeded' }),
    );
  };
  const rewards = async () =>
    (await db.fan_referral_rewards.findMany({ where: { creator_id }, orderBy: { id: 'asc' } })).map(
      (row) => row.status,
    );
  const balance = () => creditBalance(db, { creator_id, user_id: fan.id, currency: 'CHF' });
  return { creator_id, fan, link, order, join, pay, buy, refund, rewards, balance };
}
const credit = { reward_kind: 'credit', credit_minor: 500, currency: 'CHF' };

it('gibt Guthaben erst nach der Wartezeit und nur für die erste, genügend grosse Zahlung', async () => {
  const s = await setup(credit);
  const first = await s.buy(900);
  await s.buy(400);
  await s.buy(900, first.user_id);
  await s.buy(900, (await s.buy(900)).user_id);
  expect(await s.rewards()).toEqual(['pending', 'pending']);
  expect(await releaseRewards(db, undefined, fail)).toEqual([]);
  expect(await s.balance()).toBe(0);
  const [one, two] = await Promise.all(
    [15, 15].map((days) => releaseRewards(db, undefined, fail, later(days))),
  );
  expect([...one!, ...two!]).toHaveLength(2);
  expect(await s.balance()).toBe(1000);
});

it('streicht die Belohnung, wenn die Zahlung zurückging, und wartet während einer Erstattung', async () => {
  const s = await setup(credit);
  const [gone, open] = [await s.buy(900), await s.buy(900)];
  await s.refund(gone.id);
  const { id } = await requestRefund(db, { paymentId: open.id, reason: 'requested' });
  await releaseRewards(db, undefined, fail, later(15));
  expect(await s.rewards()).toEqual(['void', 'pending']);
  await db.$transaction((tx) => applyRefund(tx, id, { stripeId: `re_${randomUUID()}`, status: 'failed' }));
  await releaseRewards(db, undefined, fail, later(15));
  expect(await s.rewards()).toEqual(['void', 'granted']);
});

it('begrenzt die Belohnungen auf zwölf im Jahr', async () => {
  const s = await setup(credit);
  for (let i = 0; i < 13; i++) await s.buy(900);
  expect(await s.rewards()).toHaveLength(12);
});

it('verschiebt für einen Freimonat die nächste Abbuchung, sobald eine Mitgliedschaft läuft', async () => {
  const s = await setup({ reward_kind: 'free_month' });
  await s.buy(900);
  expect(await s.rewards()).toEqual([]);
  const friend = await user();
  const joined = await s.join(friend.id, { fan_referral_link_id: s.link.id });
  await s.pay(friend.id, { subscriptionId: joined.id }, 800);

  const moved: [string, Date][] = [];
  const move = async (id: string, to: Date) => void moved.push([id, to]);
  const at = later(15);
  // Was andere Tests offen liessen, zählt hier nicht mit.
  await releaseRewards(db, undefined, fail, at);
  expect(await releaseRewards(db, move, fail, at)).toEqual([]);
  const mine = await s.join(s.fan.id, { cancel_at_period_end: true });
  expect(await releaseRewards(db, move, fail, at)).toEqual([]);
  await db.subscriptions.update({ where: { id: mine.id }, data: { cancel_at_period_end: false } });

  // Bricht es nach der Anfrage ab, verschiebt der nächste Anlauf auf denselben Tag.
  const errors: unknown[] = [];
  const broken = async (id: string, to: Date) => {
    await move(id, to);
    throw new Error('weg');
  };
  expect(await releaseRewards(db, broken, (err) => errors.push(err), at)).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(await releaseRewards(db, move, fail, at)).toHaveLength(1);
  expect(await releaseRewards(db, move, fail, at)).toEqual([]);
  expect(moved).toHaveLength(2);
  expect(moved[0]).toEqual(moved[1]);
  const after = await db.subscriptions.findUniqueOrThrow({ where: { id: mine.id } });
  expect(after.current_period_end).toEqual(moved[0]![1]);
  const days = (after.current_period_end!.getTime() - mine.current_period_end!.getTime()) / DAY;
  expect(days).toBeGreaterThanOrEqual(28);
  expect(days).toBeLessThanOrEqual(31.1);
});

it('lässt einen Freimonat nach einem Jahr ohne Mitgliedschaft verfallen', async () => {
  const s = await setup({ reward_kind: 'free_month' });
  const friend = await user();
  const joined = await s.join(friend.id, { fan_referral_link_id: s.link.id });
  await s.pay(friend.id, { subscriptionId: joined.id }, 800);
  await releaseRewards(db, async () => {}, fail, later(400));
  expect(await s.rewards()).toEqual(['expired']);
});

it('rechnet Guthaben so an, dass Stripe den Rest noch belasten kann', () => {
  expect(usableCredit(900, 500)).toBe(500);
  expect(usableCredit(900, 2000)).toBe(900);
  expect(usableCredit(550, 500)).toBe(450);
  expect(usableCredit(900, 0)).toBe(0);
});

it('verbraucht Guthaben mit der Bestellung und gibt es bei Abbruch und Erstattung zurück', async () => {
  const s = await setup(credit);
  await s.buy(900);
  await releaseRewards(db, undefined, fail, later(15));
  const { id, total_minor } = await s.order(s.fan.id, 900, { credit: 500 });
  expect([Number(total_minor), await s.balance()]).toEqual([400, 0]);
  await abandonCheckout(db, { order_id: id }, 'expired');
  await abandonCheckout(db, { order_id: id }, 'expired');
  expect(await s.balance()).toBe(500);
  // Die Zahlung kam doch noch an.
  await completeOrder(db, id, new Date());
  await completeOrder(db, id, new Date());
  expect(await s.balance()).toBe(0);
  const payment = await s.pay(s.fan.id, { orderId: id }, 400);
  await s.refund(payment.id);
  expect(await s.balance()).toBe(500);
});
