import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { runDueAutomations } from '../src/automations';
import { createDb, type Db, type Prisma } from '../src/index';
import { syncSubscription } from '../src/purchases';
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
    return { end: () => sync('canceled') };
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
