import { randomUUID } from 'node:crypto';
import { completeOrder, recordPayment, bookPayment } from '@aera/db/purchases';
import { productLink, readProduct } from '../src/lib/wish-import';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as anyCreator, fan } from './fans';
import { createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({ billing: createFakeBilling().billing });
});
afterAll(() => h?.close());

async function creator() {
  const c = await anyCreator(h);
  await h.db.creator_features.createMany({
    data: ['tips', 'stream_tools'].map((feature) => ({ creator_id: c.id, feature, enabled: true })),
  });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home', slug: '' } });
  await h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      stripe_account_id: `acct_${c.handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  return c;
}
const settings = {
  enabled: true,
  suggestions: true,
  stream: true,
  thanks: 'Danke von uns!',
  birthday: '02-29',
};
const mic = {
  title: 'Mikrofon',
  description: 'Zweiter Gast',
  url: null,
  media_id: null,
  collective: true,
  birthday: true,
  target_minor: 10000,
};

it('liest Produktdaten und verwirft ungeeignete Links', () => {
  expect(productLink('http://127.0.0.1/')).toBe(false);
  expect(productLink('https://127.0.0.1/')).toBe(false);
  expect(productLink('https://example.com/item')).toBe(true);
  expect(
    readProduct(
      '<meta property="og:title" content="Bild &amp; Ton"><meta content="CHF" property="product:price:currency"><meta property="product:price:amount" content="49.90">',
    ),
  ).toMatchObject({ title: 'Bild & Ton', price: 4990, currency: 'CHF' });
});
it('zeigt nur freigegebene Wünsche, prüft Besitzer und hält Vorschläge privat', async () => {
  const c = await creator(),
    d = await creator(),
    u = await fan(h, 'Lea');
  const page = async () => (await c.request('GET', '/v1/creators/' + c.handle)).json().wishlist;
  const saved = await c.request('POST', '/v1/wishlist/items', mic);
  expect(saved.statusCode).toEqual(200);
  expect(await page()).toBeNull();
  const id = saved.json().items[0].id;
  expect((await d.request('POST', '/v1/wishlist/items', { ...mic, id })).statusCode).toBe(404);
  expect((await c.request('PUT', '/v1/wishlist/settings', settings)).statusCode).toBe(200);
  expect(
    (await u.request('POST', '/v1/wishlist/suggest', { creator_id: c.id, title: 'Ein Stativ', url: null }))
      .statusCode,
  ).toBe(201);
  expect((await c.request('GET', '/v1/wishlist')).json().proposals).toHaveLength(1);
  expect(await page()).toMatchObject({ items: [{ title: 'Mikrofon' }], birthday: '02-29' });
  expect(await page()).not.toHaveProperty('proposals');
  expect(await page()).not.toHaveProperty('thanks');
  await c.request('POST', '/v1/wishlist/organize', { id, action: 'archive' });
  expect((await page()).items).toEqual([]);
});
it('reserviert nur den Rest, verbucht den Wunschbetrag einmalig und berücksichtigt Erstattungen', async () => {
  const c = await creator(),
    u = await fan(h, 'Lea'),
    v = await fan(h, 'Max');
  await c.request('PUT', '/v1/wishlist/settings', settings);
  const id = (await c.request('POST', '/v1/wishlist/items', mic)).json().items[0].id;
  const buy = (who: typeof u, n: number) =>
    who.request(
      'POST',
      '/v1/checkout',
      {
        creator_id: c.id,
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: false,
        item: { kind: 'wish', id, amount_minor: n, anonymous: true, message: 'Danke!' },
      },
      { 'idempotency-key': randomUUID() },
    );
  const quote = await u.request('POST', '/v1/checkout/quote', {
    creator_id: c.id,
    currency: 'CHF',
    age_confirmed: false,
    withdrawal_waiver: false,
    item: { kind: 'wish', id, amount_minor: 6000 },
  });
  expect(quote.json()).toMatchObject({
    item_label: 'Mikrofon',
    total: { amount_minor: 6480, currency: 'CHF' },
  });
  expect((await buy(u, 9500)).statusCode).toBe(409);
  const responses = await Promise.all([buy(u, 6000), buy(v, 6000)]);
  expect(
    responses.map((r) => r.statusCode).sort(),
    JSON.stringify(responses.map((r) => r.json().code)),
  ).toEqual([201, 409]);
  const orderId = responses.find((r) => r.statusCode === 201)!.json().order_id;
  const order = await h.db.orders.findUniqueOrThrow({ where: { id: orderId } });
  expect(order.total_minor).toBe(6480n);
  const list = async () => (await c.request('GET', '/v1/wishlist')).json();
  expect((await list()).items[0].reserved_minor).toBe(6000);
  const payment = await h.db.$transaction(async (tx) => {
    const paidAt = new Date();
    await completeOrder(tx, orderId, paidAt);
    const p = await recordPayment(tx, {
      creatorId: c.id,
      userId: order.user_id,
      for: { orderId },
      method: 'card',
      currency: 'CHF',
      gross: 6480,
      tax: 0,
      chargeId: 'ch_' + randomUUID(),
      paidAt,
    });
    const costs = { processingFee: 218, settlementCurrency: 'CHF', settlementRate: 1 };
    expect(await bookPayment(tx, p.id, costs)).toBe(true);
    expect(await bookPayment(tx, p.id, costs)).toBe(false);
    return tx.payments.findUniqueOrThrow({ where: { id: p.id } });
  });
  expect(payment).toMatchObject({ creator_net_minor: 6000n, platform_fee_minor: 262n });
  expect(await list()).toMatchObject({
    items: [{ raised_minor: 6000, reserved_minor: 0 }],
    contributions: [{ name: null, message: 'Danke!' }],
  });
  expect((await buy(v, 4000)).statusCode).toBe(201);
  await h.db.refunds.create({
    data: {
      creator_id: c.id,
      payment_id: payment.id,
      amount_minor: 3240,
      reason: 'requested',
      status: 'succeeded',
      stripe_refund_id: 're_' + randomUUID(),
    },
  });
  expect(await list()).toMatchObject({
    items: [{ raised_minor: 3000 }],
    contributions: [{ amount_minor: 3000 }],
  });
});
