import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({ billing: createFakeBilling().billing });
});
afterAll(() => h?.close());

async function setup() {
  const owner = await creator(h);
  const creator_id = owner.id;
  await h.db.creator_features.createMany({
    data: ['memberships', 'shop'].map((feature) => ({ creator_id, feature, enabled: true })),
  });
  await h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: 'acct_' + owner.handle,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const tier = await h.db.tiers.create({
    data: { creator_id, rank: 1, status: 'published', name: 'Atelier' },
  });
  const price = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, amount_minor: 800, currency: 'CHF', billing_interval: 'month' },
  });
  const year = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, amount_minor: 8000, currency: 'CHF', billing_interval: 'year' },
  });
  const a = { price_id: price.id, title: 'Monatlich dabei', text: 'Im Atelier' };
  const b = { price_id: year.id, title: 'Ein Jahr dabei', text: 'Im Atelier' };
  const create = (first = a, second = b) =>
    owner.request('POST', '/v1/offer-tests', { name: 'Interner Titel', a: first, b: second });
  const start = async (first = a, second = b) => {
    const response = await create(first, second);
    expect(response.statusCode).toBe(201);
    const { id } = response.json();
    const path = '/v1/creators/' + owner.handle + '/offer-tests/' + id;
    const results = async () =>
      (await owner.request('GET', '/v1/offer-tests'))
        .json()
        .items.find((item: { id: string }) => item.id === id);
    const show = async (visitor: ReturnType<Harness['browser']>, choice = 'open') =>
      (
        await visitor.request('POST', path, { choice }, { origin: `https://${owner.handle}.aera.example` })
      ).json();
    return { id, path, results, show };
  };
  return { owner, tier, price, year, a, b, create, start };
}

it('hält Titel und Ergebnisse privat und lässt nur passende, eigene Festpreise zu', async () => {
  const c = await setup();
  const other = await setup();
  expect((await c.create(c.a, c.a)).statusCode).toBe(422);
  expect((await c.create(c.a, other.b)).statusCode).toBe(422);
  const { id, show, results, path } = await c.start();
  expect(
    (await h.browser().request('POST', path, { choice: 'accept' }, { origin: 'https://external.invalid' }))
      .statusCode,
  ).toBe(403);
  expect((await other.owner.request('PATCH', '/v1/offer-tests/' + id, { winner: null })).statusCode).toBe(
    404,
  );
  expect((await h.browser().request('GET', '/v1/offer-tests')).statusCode).toBe(401);
  const guest = h.browser();
  expect(await show(guest)).toEqual({ state: 'choice', participating: false, offer: null });
  expect(await show(guest, 'skip')).toMatchObject({ offer: { title: c.a.title, measured: false } });
  expect(Object.keys(guest.cookies)).toHaveLength(0);
  expect(await show(c.owner, 'accept')).toMatchObject({ participating: false, offer: { measured: false } });
  const view = await show(guest, 'accept');
  expect(view.participating).toBe(true);
  expect(JSON.stringify(view)).not.toContain('Interner Titel');
  expect(await show(guest)).toEqual(view);
  expect(await show(guest, 'accept')).toEqual(view);
  const item = await results();
  expect(item.a.visits + item.b.visits).toBe(1);
  await h.db.prices.update({ where: { id: c.year.id }, data: { valid_until: new Date(Date.now() + 1000) } });
  expect(await show(guest)).toMatchObject({ state: 'ended', offer: null });
  expect((await c.create()).statusCode).toBe(422);
  expect((await c.owner.request('PATCH', '/v1/offer-tests/' + id, { winner: 'b' })).statusCode).toBe(422);
  expect((await c.owner.request('PATCH', '/v1/offer-tests/' + id, { winner: 'a' })).statusCode).toBe(204);
  expect(await show(guest)).toMatchObject({ offer: { title: c.a.title, measured: false } });
  expect((await c.owner.request('PATCH', '/v1/offer-tests/' + id, { winner: null })).statusCode).toBe(204);
  expect(await show(guest, 'withdraw')).toEqual({ state: 'ended', participating: false, offer: null });
  expect(await results()).toMatchObject({ a: { visits: 0 }, b: { visits: 0 } });
});

it('wertet die erste Zahlung aus, korrigiert Erstattungen und ignoriert Verlängerungen', async () => {
  const c = await setup();
  const { id, show, results } = await c.start(c.a, { ...c.b, price_id: c.price.id });
  const buyer = await fan(h);
  const { offer } = await show(buyer, 'accept');
  const side = offer.title === c.a.title ? 'a' : 'b';
  const checkout = await buyer.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.owner.id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item: { kind: 'tier', id: c.tier.id, price_id: c.price.id },
      offer_test_id: id,
    },
    { 'idempotency-key': randomUUID() },
  );
  expect(checkout.statusCode).toBe(201);
  expect((await results())[side]).toMatchObject({ visits: 1, buyers: 0, revenue_minor: 0 });
  const { subscription_id } = checkout.json();
  const pay = (live_mode: boolean, paid_at: Date) =>
    h.db.payments.create({
      data: {
        subscription_id,
        live_mode,
        creator_id: c.owner.id,
        user_id: buyer.user.id,
        status: 'succeeded',
        method: 'card',
        currency: 'CHF',
        gross_minor: 800,
        tax_minor: 50,
        paid_at,
      },
    });
  await pay(true, new Date());
  expect((await results())[side].buyers).toBe(0);
  const payment = await pay(false, new Date());
  await pay(false, new Date(Date.now() + 86400_000));
  expect((await results())[side]).toMatchObject({ buyers: 1, revenue_minor: 750 });
  await h.db.refunds.create({
    data: {
      creator_id: c.owner.id,
      payment_id: payment.id,
      amount_minor: 200,
      status: 'succeeded',
      reason: 'requested',
    },
  });
  await h.db.payments.update({ where: { id: payment.id }, data: { status: 'partially_refunded' } });
  expect((await results())[side]).toMatchObject({ buyers: 1, revenue_minor: 550 });
  await h.db.payments.update({ where: { id: payment.id }, data: { status: 'refunded' } });
  expect((await results())[side]).toMatchObject({ buyers: 0, revenue_minor: 0 });
  await show(buyer, 'withdraw');
  expect((await results())[side].visits).toBe(0);
  expect(await h.db.offer_test_checkouts.count({ where: { subscription_id } })).toBe(0);
  expect(await h.db.subscriptions.count({ where: { id: subscription_id } })).toBe(1);
});

it('ordnet einen anderen gewählten Tarif nicht zu', async () => {
  const c = await setup();
  const { id, show } = await c.start(c.a, { ...c.b, price_id: c.price.id });
  const buyer = await fan(h);
  await show(buyer, 'accept');
  const checkout = await buyer.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.owner.id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item: { kind: 'tier', id: c.tier.id, price_id: c.year.id },
      offer_test_id: id,
    },
    { 'idempotency-key': randomUUID() },
  );
  expect(checkout.statusCode).toBe(201);
  expect(checkout.json().total.amount_minor).toBe(8000);
  expect(await h.db.offer_test_checkouts.count({ where: { creator_id: c.owner.id } })).toBe(0);
});

it('misst beim digitalen Produkt nur den Kauf nach Einwilligung und vor Testende', async () => {
  const c = await setup();
  const creator_id = c.owner.id;
  const product = await h.db.products.create({
    data: { creator_id, kind: 'file', name: 'Handbuch', slug: 'handbuch', status: 'published' },
  });
  const price = await h.db.prices.create({
    data: {
      creator_id,
      product_id: product.id,
      currency: 'CHF',
      billing_interval: 'once',
      amount_minor: 950,
    },
  });
  const a = { ...c.a, title: 'Handbuch', price_id: price.id };
  expect((await c.create(a, c.b)).statusCode).toBe(422);
  const { id, show, results } = await c.start(a, { ...a, title: 'Praxisbuch' });
  const buy = async (visitor: ReturnType<Harness['browser']>) => {
    const res = await visitor.request(
      'POST',
      '/v1/checkout',
      {
        creator_id,
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: true,
        offer_test_id: id,
        item: { kind: 'product', id: product.id },
      },
      { 'idempotency-key': randomUUID() },
    );
    expect(res.statusCode).toBe(201);
    return res.json().order_id as string;
  };
  const declined = await fan(h);
  await show(declined, 'skip');
  const ignored = await buy(declined);
  expect(await h.db.offer_test_checkouts.count({ where: { order_id: ignored } })).toBe(0);

  const buyer = await fan(h);
  const { offer } = await show(buyer, 'accept');
  const order_id = await buy(buyer);
  expect(await h.db.offer_test_checkouts.count({ where: { order_id } })).toBe(1);
  expect((await results())[offer.title === a.title ? 'a' : 'b'].buyers).toBe(0);
  await h.db.payments.create({
    data: {
      order_id,
      live_mode: false,
      creator_id,
      user_id: buyer.user.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 950,
      paid_at: new Date(),
    },
  });
  expect((await results())[offer.title === a.title ? 'a' : 'b']).toMatchObject({
    buyers: 1,
    revenue_minor: 950,
  });
  const late = await fan(h);
  await show(late, 'accept');
  expect((await c.owner.request('PATCH', '/v1/offer-tests/' + id, { winner: 'b' })).statusCode).toBe(204);
  const lateOrder = await buy(late);
  expect(await h.db.offer_test_checkouts.count({ where: { order_id: lateOrder } })).toBe(0);
  expect(await show(late)).toMatchObject({ offer: { title: 'Praxisbuch', measured: false } });
});

it('trennt Übung und Livebetrieb, überspringt Bots und erneuert abgelaufene Einwilligungen nicht automatisch', async () => {
  const c = await setup();
  const euro = await h.db.prices.create({
    data: {
      creator_id: c.owner.id,
      tier_id: c.tier.id,
      currency: 'EUR',
      amount_minor: 800,
      billing_interval: 'month',
    },
  });
  expect((await c.create(c.a, { ...c.b, price_id: euro.id })).statusCode).toBe(422);
  const { id, path, show, results } = await c.start();
  expect((await c.owner.request('GET', '/v1/offer-tests')).json().live).toBe(false);
  const bot = await h.browser().request('POST', path, { choice: 'accept' }, { 'user-agent': 'Googlebot' });
  expect(bot.json().participating).toBe(false);
  const visitor = h.browser();
  await show(visitor, 'accept');
  await h.db.offer_test_visits.updateMany({ where: { test_id: id }, data: { consented_at: new Date(0) } });
  expect(await show(visitor)).toMatchObject({ state: 'choice', participating: false });
  const item = await results();
  expect(item.a.visits + item.b.visits).toBe(1);
  await h.db.offer_tests.update({ where: { id }, data: { live: true } });
  expect(await results()).toBeUndefined();
  expect((await visitor.request('POST', path, { choice: 'open' })).statusCode).toBe(404);
});
