import { randomUUID } from 'node:crypto';
import { DEMO_CREATORS } from '@aera/core/demo';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { BankPayout, Payouts } from '../src/lib/payouts';
import { pilotMilestones } from '../src/lib/pilot-milestones';
import { fixtures } from './fixtures';
import { createHarness, type Harness } from './harness';

let h: Harness;
let bank: BankPayout[] = [];
const payouts: Payouts = {
  createAccount: async () => 'acct_pilot',
  onboardingUrl: async () => '',
  status: async () => ({ active: true, requirements: [] }),
  balance: async () => [],
  recent: async () => [...bank],
  setInterval: async () => {},
  readNotification: () => null,
};
beforeAll(async () => {
  h = await createHarness({ payouts: () => payouts });
});
afterAll(() => h?.close());

const registered_at = new Date('2025-12-01T15:00:00Z');
const created_at = new Date('2026-01-01T16:00:00Z');
const published_at = new Date('2026-01-01T23:15:00Z');
const paid = new Date('2026-01-04T09:00:00Z');

async function setup() {
  const c = await fixtures(h).creator();
  await h.db.users.update({ where: { id: c.user.id }, data: { created_at: registered_at } });
  await h.db.creators.update({ where: { id: c.id }, data: { created_at, published_at } });
  const buyer = await h.db.users.create({ data: { email: `pilot-${randomUUID()}@fanmail.ch` } });
  const sale = { creator_id: c.id, user_id: buyer.id, currency: 'CHF' };
  const order = await h.db.orders.create({
    data: { ...sale, status: 'paid', total_minor: 900, paid_at: paid },
  });
  const payment = {
    ...sale,
    order_id: order.id,
    method: 'card',
    gross_minor: 900,
    status: 'succeeded',
    live_mode: true,
    paid_at: paid,
  };
  const read = async (live = true) => (await pilotMilestones(h.db, [c.id], live)).get(c.id)!;
  return { c, buyer, payment, read };
}

it('trennt Registrierung und Creator-Start und übernimmt nur externe Besuchstage ab Veröffentlichung', async () => {
  const { c } = await setup();
  const other = await fixtures(h).creator();
  await h.db.creators.update({ where: { id: c.id }, data: { status: 'draft' } });
  const visit = { creator_id: c.id, metric: 'visits', value: 1 };
  await h.db.analytics_daily.createMany({
    data: [
      { ...visit, day: new Date('2026-01-01') }, // Am Veröffentlichungsort ist bei Freigabe bereits der 2. Januar.
      { ...visit, day: new Date('2026-01-02'), metric: 'page_views' },
      { ...visit, day: new Date('2026-01-02'), value: 0 },
      { ...visit, day: new Date('2026-01-05') },
      { ...visit, day: new Date('2026-01-03'), dimension: 'direct' },
    ],
  });
  const rows = await pilotMilestones(h.db, [c.id, other.id, randomUUID()], true);
  expect(rows.size).toBe(2);
  expect(rows.get(c.id)).toEqual({
    registered_at,
    created_at,
    published_at,
    first_visit_on: '2026-01-03',
    first_sale_at: null,
    access_ms: null,
    payout_expected_on: null,
  });
  expect(rows.get(other.id)).toMatchObject({ published_at: null, first_visit_on: null });
});

it('schliesst vorhandene Demoseiten auch bei einer grossgeschriebenen UUID aus', async () => {
  const owner = await h.db.users.create({ data: { email: 'demo-pilot@example.test' } });
  const id = DEMO_CREATORS['demo-mira'];
  await h.db.creators.create({
    data: { id, owner_user_id: owner.id, handle: 'demopilot', name: 'Demoseite' },
  });
  expect(await pilotMilestones(h.db, [id.toUpperCase()], true)).toEqual(new Map());
});

it('hält Live-, Test- und alte Zahlungen auseinander und schliesst Eigenkäufe und volle Erstattungen aus', async () => {
  const { c, payment, read } = await setup();
  const testFan = await fixtures(h).fan(c, 'Test');
  const staff = await h.db.users.create({ data: { email: randomUUID() + '@team.ch' } });
  await h.db.platform_roles.create({ data: { user_id: staff.id, role: 'admin' } });
  const early = new Date('2026-01-03T12:00:00Z');
  await h.db.payments.createMany({
    data: [
      { ...payment, paid_at: early, status: 'processing' },
      { ...payment, paid_at: early, status: 'disputed' },
      { ...payment, paid_at: early, status: 'refunded' },
      { ...payment, paid_at: null },
      { ...payment, paid_at: registered_at },
      { ...payment, paid_at: early, user_id: c.user.id },
      { ...payment, paid_at: early, user_id: testFan.id },
      { ...payment, paid_at: early, user_id: staff.id },
      { ...payment, paid_at: early, live_mode: null },
      { ...payment, paid_at: early, live_mode: false },
    ],
  });
  expect((await read()).first_sale_at).toBeNull();
  expect((await read(false)).first_sale_at).toEqual(early);
  const purchase = await h.db.payments.create({ data: { ...payment, status: 'partially_refunded' } });
  const later = new Date('2026-02-15T17:00:00Z');
  await h.db.payments.create({ data: { ...payment, paid_at: later } });
  expect((await read()).first_sale_at).toEqual(paid);
  await h.db.payments.update({ where: { id: purchase.id }, data: { status: 'refunded' } });
  expect((await read()).first_sale_at).toEqual(later);
});

it('misst nur den nutzbaren Zugang des Käufers aus genau dem ersten Auftrag', async () => {
  const { c, buyer, payment, read } = await setup();
  await h.db.payments.create({ data: payment });
  const access = {
    creator_id: c.id,
    user_id: buyer.id,
    source_type: 'order',
    source_id: payment.order_id,
    resource_type: 'product',
    resource_id: randomUUID(),
    starts_at: paid,
    created_at: new Date(+paid + 300),
  };
  await h.db.entitlements.createMany({
    data: [
      { ...access, source_id: randomUUID() },
      { ...access, resource_id: randomUUID(), user_id: c.user.id },
      { ...access, resource_id: randomUUID(), created_at: new Date(+paid - 1) },
      { ...access, resource_id: randomUUID(), revoked_at: access.created_at, revoke_reason: 'refund' },
    ],
  });
  expect((await read()).access_ms).toBeNull();
  await h.db.entitlements.create({ data: { ...access, starts_at: new Date(+paid + 2200) } });
  expect((await read()).access_ms).toBe(2200);
});

it('verwechselt bei Abos eine spätere Freischaltung nicht mit dem ersten Zugang', async () => {
  const { c, buyer, payment, read } = await setup();
  const tier = await c.tier('Zugang', 1);
  const subscription_id = await fixtures(h).subscribe(c, buyer.id, tier);
  const booked = new Date(+paid + 3900);
  await h.db.payments.create({ data: { ...payment, subscription_id, order_id: null, created_at: booked } });
  const grant = await h.db.entitlements.create({
    data: {
      creator_id: c.id,
      user_id: buyer.id,
      source_type: 'subscription',
      source_id: subscription_id,
      resource_type: 'tier',
      resource_id: tier.id,
      starts_at: booked,
      created_at: booked,
    },
  });
  expect((await read()).access_ms).toBe(3900);
  await h.db.entitlements.update({ where: { id: grant.id }, data: { created_at: new Date(+paid + 8000) } });
  expect((await read()).access_ms).toBeNull();
});

it('zeigt ausschliesslich das erwartete Datum einer als bezahlt gemeldeten Bankauszahlung im richtigen Modus', async () => {
  const { c, payment, read } = await setup();
  await h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      stripe_account_id: 'acct_pilot',
    },
  });
  const { id } = await h.db.payments.create({ data: payment });
  await h.db.transfers.create({
    data: {
      creator_id: c.id,
      payment_id: id,
      kind: 'sale',
      status: 'sent',
      amount_minor: 800,
      currency: 'CHF',
    },
  });
  const payout: BankPayout = {
    id: 'po_pilot',
    status: 'in_transit',
    liveMode: true,
    currency: 'CHF',
    amount: 800,
    failure: null,
    createdAt: new Date('2026-01-10'),
    arrivalDate: new Date('2026-01-14'),
  };
  bank = [
    payout,
    { ...payout, id: 'po_test', status: 'paid', liveMode: false },
    { ...payout, id: 'po_unknown', status: 'paid', liveMode: undefined },
    { ...payout, id: 'po_negative', status: 'paid', amount: -800 },
  ];
  const sync = async () => {
    await h.redis.del(`payout-list:${c.id}`);
    await c.get('/payouts');
    return (await read()).payout_expected_on;
  };
  expect(await sync()).toBeNull();
  bank = [{ ...payout, status: 'paid' }];
  expect(await sync()).toBe('2026-01-14');
  bank = [{ ...payout, status: 'failed', failure: 'account_closed' }];
  expect(await sync()).toBeNull();
});
