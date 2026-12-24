import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { runDueAutomations } from '../src/automations';
import { redeemGift } from '../src/gifts';
import { createDb, type Db, type Prisma } from '../src/index';
import { updateMembership } from '../src/memberships';
import { completeOrder, createOrder, syncSubscription } from '../src/purchases';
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
const user = (display_name: string | null = null) =>
  db.users.create({ data: { email: `${randomUUID()}@example.com`, display_name } });
const fail = (err: unknown) => {
  throw err;
};
const run = () => runDueAutomations(db, fail);

async function creator(messages: { delay_hours: number; text: string }[], more: object = {}) {
  const owner = await user('Mira');
  const row = await db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle: `c-${randomBytes(5).toString('hex')}`,
      name: 'Mira',
      status: 'published',
      creator_features: { create: { feature: 'inbox', enabled: true } },
    },
  });
  const creator_id = row.id;
  const tier = await db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  const price = await db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', amount_minor: 800, billing_interval: 'month' },
  });
  const automation = await db.automations.create({
    data: {
      creator_id,
      kind: 'welcome',
      name: 'Willkommen',
      trigger: 'member_started',
      conditions: { once: true },
      actions: messages.map((m) => ({ type: 'message', ...m })) as Prisma.InputJsonArray,
      enabled: true,
      ...more,
    },
  });
  const join = async (user_id: string) => {
    const sub = await db.subscriptions.create({
      data: {
        creator_id,
        user_id,
        tier_id: tier.id,
        price_id: price.id,
        currency: 'CHF',
        status: 'incomplete',
        stripe_subscription_id: `sub_${randomUUID()}`,
      },
    });
    const state = (status: 'active' | 'canceled') => ({
      stripeId: sub.stripe_subscription_id!,
      status,
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * DAY),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      endedAt: status === 'canceled' ? new Date() : null,
    });
    const sync = (status: 'active' | 'canceled') =>
      db.$transaction((tx) => syncSubscription(tx, sub.id, state(status)));
    // Stripe meldet denselben Stand oft mehrmals.
    await sync('active');
    await sync('active');
    return { id: sub.id, end: () => sync('canceled') };
  };
  return { ...row, tier, automation, join };
}
const texts = async (user_id: string) =>
  (
    await db.messages.findMany({
      where: { conversations: { user_id } },
      orderBy: { created_at: 'asc' },
    })
  ).map((m) => m.body);
/** Lässt die Zeit für alles Geplante vergehen. */
const later = (user_id: string) =>
  db.automation_runs.updateMany({ where: { user_id, status: 'waiting' }, data: { due_at: new Date() } });

it('begrüsst neue Mitglieder in der festgelegten Folge, jede Nachricht einmal', async () => {
  const c = await creator([
    { delay_hours: 0, text: 'Hallo {name}!' },
    { delay_hours: 48, text: 'Schon umgesehen?' },
  ]);
  const lea = await user('Lea');
  await c.join(lea.id);
  const [notice, ...rest] = await run();
  expect(rest).toEqual([]);
  expect(notice!.users).toEqual([lea.id, c.owner_user_id]);
  expect(await run()).toEqual([]);
  expect(await texts(lea.id)).toEqual(['Hallo Lea!']);
  const waiting = await db.automation_runs.findFirstOrThrow({
    where: { user_id: lea.id, status: 'waiting' },
  });
  expect(waiting.due_at.getTime()).toBeGreaterThan(Date.now() + 47 * 3600_000);

  // Der Text gilt so, wie er beim Versand dasteht.
  await db.automations.update({
    where: { id: c.automation.id },
    data: {
      actions: [
        { type: 'message', delay_hours: 0, text: 'x' },
        { type: 'message', delay_hours: 48, text: 'Neuer Text' },
      ],
    },
  });
  await later(lea.id);
  // Zwei Worker gleichzeitig verschicken nichts doppelt.
  const both = await Promise.all([run(), run()]);
  expect(both.flat()).toHaveLength(1);
  expect(await texts(lea.id)).toEqual(['Hallo Lea!', 'Neuer Text']);
  // Der Creator hat das Gespräch dadurch nicht gelesen.
  expect(await db.conversations.findFirst({ where: { user_id: lea.id } })).toMatchObject({
    creator_read_at: null,
  });
});

it('hört auf, wenn die Mitgliedschaft endet, und begrüsst Zurückgekehrte nicht nochmals', async () => {
  const c = await creator([
    { delay_hours: 0, text: 'Hallo' },
    { delay_hours: 24, text: 'Noch da?' },
  ]);
  const lea = await user();
  const membership = await c.join(lea.id);
  await run();
  await membership.end();
  await later(lea.id);
  await run();
  expect(await texts(lea.id)).toEqual(['Hallo']);
  await c.join(lea.id);
  await later(lea.id);
  await run();
  expect(await texts(lea.id)).toEqual(['Hallo']);
});

it('schreibt nicht, wo der Creator es nicht will oder nicht darf', async () => {
  const c = await creator([{ delay_hours: 0, text: 'Hallo' }]);
  const [blocked, off, offline, other] = [await user(), await user(), await user(), await user()];
  await db.conversations.create({
    data: { creator_id: c.id, user_id: blocked.id, blocked_at: new Date() },
  });
  await c.join(blocked.id);
  await run();
  await c.join(off.id);
  await db.automations.update({ where: { id: c.automation.id }, data: { enabled: false } });
  await run();
  await db.automations.update({
    where: { id: c.automation.id },
    data: { enabled: true, conditions: { tier_ids: [randomUUID()] } },
  });
  await c.join(other.id);
  await db.automations.update({ where: { id: c.automation.id }, data: { conditions: {} } });
  await c.join(offline.id);
  await db.creators.update({ where: { id: c.id }, data: { status: 'suspended' } });
  await run();
  for (const person of [blocked, off, offline, other]) expect(await texts(person.id)).toEqual([]);
  const runs = await db.automation_runs.findMany({ where: { automation_id: c.automation.id } });
  expect(runs.map((r) => r.status)).toEqual(['skipped', 'skipped', 'skipped']);
});

it('hält einen Fehler fest und macht mit den anderen weiter', async () => {
  const broken = await creator([], { actions: [{ type: 'gibt_es_nicht', delay_hours: 0 }] });
  const fine = await creator([{ delay_hours: 0, text: 'Hallo' }]);
  const [lea, noa] = [await user(), await user()];
  await broken.join(lea.id);
  await fine.join(noa.id);
  const errors: unknown[] = [];
  await runDueAutomations(db, (err) => errors.push(err));
  expect(errors).toHaveLength(1);
  expect(await texts(noa.id)).toEqual(['Hallo']);
  expect(await db.automation_runs.findFirst({ where: { user_id: lea.id } })).toMatchObject({
    status: 'failed',
    error: expect.stringContaining('gibt_es_nicht'),
  });
});

it('verabschiedet Mitglieder beim Kündigen und nach dem Ende, ausser sie bleiben doch', async () => {
  const farewell = [{ delay_hours: 24, text: 'Schade' }];
  const c = await creator(farewell, { kind: 'custom', trigger: 'member_canceling', conditions: {} });
  await db.automations.create({
    data: {
      creator_id: c.id,
      kind: 'custom',
      name: 'Ende',
      trigger: 'member_ended',
      actions: [{ type: 'message', delay_hours: 24, text: 'Bis bald' }],
      enabled: true,
    },
  });
  const [stays, leaves, returns] = [await user(), await user(), await user()];
  const cancel = (id: string, on: boolean) =>
    db.$transaction((tx) =>
      updateMembership(tx, id, { cancel_at_period_end: on }, on ? 'cancel_scheduled' : 'cancel_reverted'),
    );
  const first = await c.join(stays.id);
  await cancel(first.id, true);
  await cancel(first.id, false);
  const second = await c.join(leaves.id);
  await cancel(second.id, true);
  await later(leaves.id);
  await run();
  await second.end();
  const third = await c.join(returns.id);
  await third.end();
  await c.join(returns.id);
  for (const person of [stays, leaves, returns]) await later(person.id);
  await run();
  expect(await texts(stays.id)).toEqual([]);
  expect(await texts(leaves.id)).toEqual(['Schade', 'Bis bald']);
  expect(await texts(returns.id)).toEqual([]);

  // Löscht der Creator sein Konto, verabschiedet er niemanden mehr.
  const last = await user();
  await cancel((await c.join(last.id)).id, true);
  await later(last.id);
  await db.deletion_requests.create({
    data: { user_id: c.owner_user_id, status: 'scheduled', execute_at: new Date(Date.now() + 30 * DAY) },
  });
  await run();
  expect(await texts(last.id)).toEqual([]);
});

it('schenkt nach dem Kauf Zugang und dankt für Trinkgeld', async () => {
  const c = await creator([], { kind: 'custom', trigger: 'tipped', conditions: {} });
  const bonus = await db.products.create({
    data: { creator_id: c.id, kind: 'file', name: 'Bonus', slug: 'bonus', status: 'published' },
  });
  const [wanted, other] = await Promise.all(
    ['a', 'b'].map((slug) =>
      db.products.create({
        data: { creator_id: c.id, kind: 'file', name: slug, slug, status: 'published' },
      }),
    ),
  );
  await db.automations.update({
    where: { id: c.automation.id },
    data: { actions: [{ type: 'message', delay_hours: 0, text: 'Danke!' }] },
  });
  await db.automations.create({
    data: {
      creator_id: c.id,
      kind: 'custom',
      name: 'Bonus',
      trigger: 'purchased',
      conditions: { item_ids: [wanted!.id] },
      actions: [{ type: 'access', delay_hours: 0, resource_type: 'product', resource_id: bonus.id, days: 7 }],
      enabled: true,
    },
  });
  const buy = async (user_id: string, line: Parameters<typeof createOrder>[1]['line']) => {
    const order = await createOrder(db, {
      creatorId: c.id,
      userId: user_id,
      currency: 'CHF',
      line,
      checkoutTokenHash: randomBytes(32),
      withdrawalWaiverAt: null,
    });
    await db.$transaction((tx) => completeOrder(tx, order.id, new Date()));
    return order;
  };
  const [lea, noa] = [await user(), await user()];
  await buy(lea.id, { kind: 'product', productId: wanted!.id, amount: 500 });
  await buy(noa.id, { kind: 'product', productId: other!.id, amount: 500 });
  await buy(noa.id, { kind: 'tip', amount: 500 });
  const refunded = await buy(lea.id, { kind: 'tip', amount: 500 });
  await db.orders.update({ where: { id: refunded.id }, data: { status: 'refunded' } });
  await run();
  const gifts = await db.entitlements.findMany({ where: { creator_id: c.id, source_type: 'manual' } });
  expect(gifts).toMatchObject([{ user_id: lea.id, resource_id: bonus.id }]);
  expect(gifts[0]!.ends_at!.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  expect(await texts(noa.id)).toEqual(['Danke!']);
  expect(await texts(lea.id)).toEqual([]);
});

it('begrüsst auch, wer eine geschenkte Mitgliedschaft einlöst', async () => {
  const c = await creator([
    { delay_hours: 0, text: 'Hallo {name}!' },
    { delay_hours: 48, text: 'Schon umgesehen?' },
  ]);
  const every = await db.automations.create({
    data: {
      creator_id: c.id,
      kind: 'custom',
      name: 'Backstage',
      trigger: 'member_started',
      conditions: { tier_ids: [c.tier.id] },
      actions: [{ type: 'message', delay_hours: 0, text: 'Willkommen in Backstage' }],
      enabled: true,
    },
  });
  const lea = await user('Lea');
  const giver = await user();
  const redeem = async () => {
    const order = await createOrder(db, {
      creatorId: c.id,
      userId: giver.id,
      currency: 'CHF',
      line: { kind: 'gift', tierId: c.tier.id, months: 3, amount: 2400 },
      checkoutTokenHash: randomBytes(32),
      withdrawalWaiverAt: null,
    });
    await db.$transaction((tx) => completeOrder(tx, order.id, new Date()));
    const { id } = await db.gifts.findFirstOrThrow({ where: { order_items: { order_id: order.id } } });
    await db.$transaction((tx) => redeemGift(tx, id, lea.id));
    return id;
  };
  const gift = await redeem();
  await run();
  expect((await texts(lea.id)).sort()).toEqual(['Hallo Lea!', 'Willkommen in Backstage']);

  // Ein zweites Geschenk verlängert nur und begrüsst nicht nochmals.
  await redeem();
  expect(await db.automation_runs.count({ where: { user_id: lea.id, automation_id: every.id } })).toBe(1);

  // Nach einer Erstattung bleibt der Rest des Ablaufs aus.
  await db.entitlements.updateMany({
    where: { source_id: gift },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  await later(lea.id);
  await run();
  expect(await texts(lea.id)).toHaveLength(2);
});
