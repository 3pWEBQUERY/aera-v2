import { randomUUID } from 'node:crypto';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({ billing: createFakeBilling().billing });
});
afterAll(() => h?.close());

let count = 0;
const CHF = (amount_minor: number, more: object = {}) => ({
  currency: 'CHF',
  model: 'fixed',
  amount_minor,
  billing_interval: 'once',
  ...more,
});

/** Veröffentlichte Seite mit bestätigter Auszahlung. */
async function creator() {
  const handle = `laden${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  for (const [n, body] of [
    [1, { name: 'Mira Vale', handle, birth_date: '1996-03-14' }],
    [2, { creator_types: ['art'] }],
    [3, { features: [{ key: 'shop', enabled: true }] }],
    [4, { accent_color: '#3b5bdb' }],
    [5, { kind: 'skip' }],
  ] as const) {
    const done = await client.request('PUT', `/v1/onboarding/steps/${n}`, body);
    expect(done.statusCode).toBe(200);
  }
  const { id } = await h.db.creators.update({ where: { handle }, data: { status: 'published' } });
  await h.db.payout_accounts.create({
    data: {
      creator_id: id,
      stripe_account_id: `acct_${handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const send = (method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: object) =>
    client.request(method, `/v1/products${path}`, body);
  const file = async (file_name = 'heft.pdf') => {
    const media = {
      kind: 'file',
      purpose: 'product',
      file_name,
      mime_type: 'application/pdf',
      size_bytes: 3,
    };
    const upload = (await client.request('POST', '/v1/media', media)).json();
    const row = await h.db.media_assets.findUniqueOrThrow({ where: { id: upload.media_id } });
    h.files.set(row.storage_key!, Buffer.from('abc'));
    const done = await client.request('POST', `/v1/media/${row.id}/complete`);
    expect(done.json()).toMatchObject({ status: 'processing' });
    await h.db.media_assets.update({ where: { id: row.id }, data: { status: 'ready' } });
    return row.id;
  };
  const make = async (body: object) => {
    const made = await send('POST', '', body);
    expect(made.statusCode).toBe(201);
    return made.json();
  };
  return { ...client, id, handle, send, file, make };
}

const address = { name: 'Maja Beispiel', street: 'Testweg 1', city: 'Basel', zip: '4000', country: 'CH' };
async function fixture(mode: 'unique' | 'made' = 'unique') {
  const c = await creator();
  const rate = {
    id: randomUUID(),
    name: 'Post',
    price: 400,
    free_from: null,
    per_kg: 100,
    days: '2–3',
    countries: ['CH'],
    pickup: false,
    express: false,
  };
  const save = await c.request('PUT', '/v1/shop/settings', {
    origin: address,
    returns: 'Basel',
    member_free: false,
    pickup_info: '',
    rates: [rate],
  });
  expect(save.statusCode, save.body).toBe(200);
  const v = {
    id: randomUUID(),
    name: 'Rot',
    sku: 'INTERN',
    capacity: 1,
    price: 1500,
    image: null,
    warehouse: '',
  };
  const o = { id: randomUUID(), label: 'Name', kind: 'text', extra: 200, choices: [], required: true };
  const goods = {
    mode,
    variants: [v],
    options: [o],
    gallery: [],
    materials: 'Wolle',
    grams: 200,
    days: 5,
    care: '',
    video: '',
    members_only: false,
    early_hours: 0,
    discount: 0,
    sale: null,
    release: null,
    posts: [],
    dimensions: '',
    collection: '',
  };
  const p = await c.make({
    name: 'Schal',
    kind: mode === 'made' ? 'custom' : 'physical',
    goods,
    status: 'published',
    prices: [CHF(1000)],
  });
  const line = { product: p.id, variant: v.id, qty: 1, answers: { [o.id]: 'Maja' } };
  const item = {
    kind: 'cart',
    lines: [line],
    address,
    billing: null,
    rate: rate.id,
    note: '',
    expected: 2200,
  };
  const input = { item, creator_id: c.id, currency: 'CHF', age_confirmed: true, withdrawal_waiver: false };
  const buyer = await h.signIn('kunde' + ++count + '@example.com');
  const buy = (body: object = input, client = buyer) =>
    client.request('POST', '/v1/checkout', body, { 'idempotency-key': randomUUID() });
  return { p, c, line, input, item, buyer, buy, v, goods };
}
it('nennt bei fehlerhaften Produktangaben das Feld und die betroffene Variante', async () => {
  const { c, p, goods, v } = await fixture('made');
  const check = async (patch: object, field: string) => {
    const response = await c.send('PATCH', '/' + p.id, { goods: { ...goods, ...patch } });
    expect(response.statusCode).toBe(422);
    expect(response.json().errors).toContainEqual(expect.objectContaining({ field }));
  };
  await check({ variants: [v, { ...v, id: randomUUID(), image: randomUUID() }] }, 'goods.variants.1.image');
  await check({ gallery: [randomUUID()] }, 'goods.gallery.0');
  await check({ options: [{ ...goods.options[0], kind: 'choice' }] }, 'goods.options.0.choices');
  await check({ box_tier: randomUUID() }, 'goods.box_tier');
  await check({ options: [], box_tier: randomUUID() }, 'goods.box_tier');
});
it('kann ältere Varianten weiter bearbeiten und gibt veraltete Anbieterfelder nicht aus', async () => {
  const { p, c, v, goods, buy, buyer } = await fixture();
  await h.db.products.update({
    where: { id: p.id },
    data: { goods: { ...goods, variants: [{ ...v, legacy_provider_id: '123' }] } },
  });
  const product = (await c.request('GET', '/v1/products/' + p.id)).json();
  expect(product.goods.variants).toEqual([v]);
  expect((await c.send('PATCH', '/' + p.id, { goods: product.goods })).statusCode).toBe(200);
  const id = (await buy()).json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, id, new Date()));
  await h.db
    .$executeRaw`UPDATE shipments SET details = jsonb_set(details, '{lines,0,legacy_provider_id}', '"123"') WHERE order_id = ${id}::uuid`;
  for (const response of [
    await c.request('GET', '/v1/shop/orders'),
    await buyer.request('GET', '/v1/me/shipments'),
  ]) {
    const line = response.json().items[0].details.lines[0];
    expect(line.variant).toBe(v.id);
    expect(line).not.toHaveProperty('legacy_provider_id');
  }
});
it('reserviert das Einzelstück genau einmal, schützt Adressen und prüft Retouren', async () => {
  const { p, c, line, input, item, buyer, buy } = await fixture();
  const stranger = await h.signIn('fremd@example.com');
  const get = () => buyer.request('GET', '/v1/creators/' + c.handle + '/products/' + p.slug);
  const view = await get();
  expect(view.body).not.toContain('INTERN');
  expect(view.json().goods.variants[0].left).toBe(1);
  expect((await buy({ ...input, item: { ...item, expected: 1 } })).statusCode).toBe(409);
  expect(
    (await buy({ ...input, item: { ...item, address: { ...address, country: 'US' } } })).statusCode,
  ).toBe(422);
  expect((await buy({ ...input, item: { ...item, lines: [line, line] } })).statusCode).toBe(409);
  const both = await Promise.all([buy(), buy(input, stranger)]);
  expect(both.map((r) => r.statusCode).sort(), both.map((r) => r.body).join()).toEqual([201, 409]);
  const index = both.findIndex((r) => r.statusCode === 201);
  const [owner, other] = index === 0 ? [buyer, stranger] : [stranger, buyer];
  const id = both[index]!.json().order_id;
  expect((await get()).json().goods.variants[0].left).toBe(0);
  await h.db.$transaction((tx) => completeOrder(tx, id, new Date()));
  expect(await h.db.entitlements.count({ where: { source_id: id } })).toBe(0);
  expect((await other.request('GET', '/v1/me/shipments')).body).not.toContain('Testweg');
  expect((await owner.request('GET', '/v1/me/shipments')).body).not.toContain('INTERN');
  expect((await c.request('GET', '/v1/shop/orders')).body).toContain('INTERN');
  const transition = (status: string) =>
    c.request('PATCH', '/v1/shop/orders/' + id, { status, tracking: 'CH123', tracking_url: null });
  expect((await transition('done')).statusCode).toBe(409);
  expect((await transition('sent')).statusCode).toBe(200);
  const path = '/v1/me/shipments/' + id + '/return';
  expect((await other.request('POST', path, { note: 'falsch' })).statusCode).toBe(404);
  expect((await owner.request('POST', path, { note: 'zu gross' })).statusCode).toBe(200);
  expect((await transition('return_approved')).statusCode).toBe(200);
  expect((await transition('returned')).statusCode).toBe(200);
  expect((await get()).json().goods.variants[0].left).toBe(1);
});
it('schaltet aus einem gemischten Warenkorb nur den Download frei und gibt nach Herstellung den Platz frei', async () => {
  const { c, p, buy, input, item, buyer, line } = await fixture('made');
  const digital = await c.make({
    name: 'PDF',
    kind: 'file',
    file_media_ids: [await c.file()],
    status: 'published',
    prices: [CHF(400)],
  });
  const mixed = {
    ...input,
    item: {
      ...item,
      expected: 2600,
      lines: [line, { product: digital.id, variant: null, answers: {}, qty: 1 }],
    },
  };
  expect((await buy(mixed)).statusCode).toBe(422);
  const paid = await buy({ ...mixed, withdrawal_waiver: true });
  expect(paid.statusCode, paid.body).toBe(201);
  const id = paid.json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, id, new Date()));
  expect((await h.db.entitlements.findMany({ where: { source_id: id } })).map((e) => e.resource_id)).toEqual([
    digital.id,
  ]);
  expect((await buy()).statusCode).toBe(409);
  expect(
    (
      await c.request('PATCH', '/v1/shop/orders/' + id, {
        status: 'ready',
        tracking: null,
        tracking_url: null,
      })
    ).statusCode,
  ).toBe(200);
  expect((await buy()).statusCode).toBe(201);
  expect((await buyer.request('GET', '/v1/products/' + p.id + '/delivery')).statusCode).not.toBe(200);
});
it('bezieht nur den Warenwert in die Plattformgebühr ein', async () => {
  const { buy, c, buyer } = await fixture();
  const id = (await buy()).json().order_id;
  const { bookPayment } = await import('@aera/db/purchases');
  await h.db.$transaction(async (tx) => {
    await completeOrder(tx, id, new Date());
    const payment = await tx.payments.create({
      data: {
        creator_id: c.id,
        user_id: buyer.user.id,
        order_id: id,
        status: 'succeeded',
        stripe_charge_id: 'ch_' + id,
        paid_at: new Date(),
        method: 'card',
        currency: 'CHF',
        gross_minor: 2200,
      },
    });
    await bookPayment(tx, payment.id, { processingFee: 70, settlementCurrency: 'CHF', settlementRate: 1 });
    const row = await tx.payments.findUniqueOrThrow({ where: { id: payment.id } });
    expect(Number(row.platform_fee_minor)).toBe(85);
    expect(Number(row.creator_net_minor)).toBe(2045);
  });
});
it('löst ein Monatspaket nur nach Zustimmung und bezahlter Mitgliedschaft einmal aus', async () => {
  const { buyer, c, p, goods, item, v } = await fixture('made');
  const { dueBoxes } = await import('@aera/db/boxes');
  const creator_id = c.id,
    user_id = buyer.user.id;
  const tier = await h.db.tiers.create({ data: { creator_id, name: 'Box', rank: 1, status: 'published' } });
  const tier_id = tier.id;
  const price = await h.db.prices.create({
    data: {
      creator_id,
      tier_id,
      currency: 'CHF',
      billing_interval: 'month',
      model: 'fixed',
      amount_minor: 5000,
    },
  });
  const sub = await h.db.subscriptions.create({
    data: {
      creator_id,
      user_id,
      tier_id,
      price_id: price.id,
      currency: 'CHF',
      stripe_subscription_id: 'sub_' + randomUUID(),
      status: 'active',
      current_period_start: new Date(),
      current_period_end: new Date(Date.now() + 86400000),
    },
  });
  const result = await c.send('PATCH', '/' + p.id, { goods: { ...goods, options: [], box_tier: tier_id } });
  expect(result.statusCode, result.body).toBe(200);
  const subscribe = () =>
    buyer.request('PUT', '/v1/me/boxes', {
      product_id: p.id,
      tier_id,
      variant: v.id,
      rate: item.rate,
      destination: address,
      confirm: true,
    });
  expect((await subscribe()).statusCode).toBe(409);
  await h.db.payments.create({
    data: {
      creator_id,
      user_id,
      subscription_id: sub.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 5000,
      paid_at: new Date(),
    },
  });
  expect((await subscribe()).statusCode).toBe(200);
  expect((await subscribe()).statusCode).toBe(200);
  await dueBoxes(h.db);
  const orders = await h.db.orders.findMany({ where: { user_id, creator_id } });
  expect(orders).toHaveLength(1);
  expect(Number(orders[0]!.total_minor)).toBe(0);
  expect((await buyer.request('GET', '/v1/me/boxes')).json().items).toHaveLength(1);
  await h.db.shipments.update({ where: { order_id: orders[0]!.id }, data: { status: 'done' } });
  await h.db.shop_boxes.updateMany({ where: { user_id }, data: { next_at: new Date(0) } });
  await Promise.all([dueBoxes(h.db), dueBoxes(h.db)]);
  expect(await h.db.orders.count({ where: { user_id, creator_id } })).toBe(2);
  expect((await buyer.request('DELETE', '/v1/me/boxes/' + p.id)).statusCode).toBe(200);
  expect((await buyer.request('GET', '/v1/me/boxes')).json().items).toHaveLength(0);
});
it('prüft Tarif, Händler und bestätigten Preis vor dem Etikett und verhindert Doppelkauf', async () => {
  const { c, buy } = await fixture();
  const id = (await buy()).json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, id, new Date()));
  const path = '/v1/shop/orders/' + id;
  const rate = () => c.request('POST', path + '/rates', { length: 20, width: 12, height: 4, weight: 300 });
  const purchase = (rate: string) => c.request('POST', path + '/fulfill', { rate, confirm: true });
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (String(url) === 'https://api.goshippo.com/shipments/' && options?.method === 'POST')
      return Response.json({
        rates: [
          {
            object_id: 'quote',
            amount: '6.00',
            currency: 'CHF',
            provider: 'Post',
            servicelevel: { name: 'B' },
          },
        ],
      });
    if (String(url) === 'https://api.goshippo.com/transactions/')
      return Response.json({
        status: 'SUCCESS',
        label_url: 'https://example.com/label.pdf',
        tracking_number: '123',
        tracking_url_provider: 'https://example.com/track',
      });
    if (String(url).includes('myshopify.com/admin/api/'))
      return Response.json({ data: { shop: { currencyCode: 'CHF' }, productVariants: { nodes: [] } } });
    throw new Error('unexpected request');
  });
  vi.stubEnv(
    'SHOP_CONNECTIONS',
    JSON.stringify({
      [c.id]: { shippo: 'test-only', shopify: 'test.myshopify.com', shopify_token: 'test-only' },
    }),
  );
  try {
    expect((await rate()).statusCode).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    const plan = await h.db.creator_plans.create({
      data: {
        creator_id: c.id,
        plan_code: 'pro',
        status: 'active',
        stripe_subscription_id: 'sub_' + randomUUID(),
        current_period_start: new Date(),
        current_period_end: new Date(Date.now() + 300000),
      },
    });
    expect((await c.request('GET', '/v1/shop/import')).statusCode).toBe(403);
    const settings = await c.request('GET', '/v1/shop/settings');
    expect(settings.body).not.toContain('test-only');
    expect(settings.json().providers).toEqual({ shippo: true, shopify: false });
    expect((await c.request('POST', path + '/fulfill', { rate: null, confirm: true })).statusCode).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
    expect((await rate()).statusCode).toBe(200);
    expect((await purchase('other')).statusCode).toBe(409);
    const results = await Promise.all([purchase('quote'), purchase('quote')]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(fetch).toHaveBeenCalledTimes(2);
    await h.db.creator_plans.update({ where: { id: plan.id }, data: { plan_code: 'business' } });
    expect((await c.request('GET', '/v1/shop/settings')).json().providers).toEqual({
      shippo: true,
      shopify: true,
    });
    expect((await c.request('GET', '/v1/shop/import')).json()).toMatchObject({ currency: 'CHF', items: [] });
  } finally {
    fetch.mockRestore();
    vi.unstubAllEnvs();
  }
});
it('berücksichtigt Vorabzugang, Mitgliederrabatt, Personalisierung und Gratisversand gemeinsam', async () => {
  const { c, p, buyer, input, goods } = await fixture();
  const settings = (await c.request('GET', '/v1/shop/settings')).json().config;
  await c.request('PUT', '/v1/shop/settings', { ...settings, member_free: true });
  const release = new Date(Date.now() + 3600000).toISOString();
  await c.send('PATCH', '/' + p.id, {
    goods: { ...goods, members_only: true, early_hours: 24, release, discount: 10 },
  });
  const quote = () => buyer.request('POST', '/v1/checkout/quote', input);
  expect((await quote()).statusCode).toBe(409);
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, rank: 1, name: 'Stammgast', status: 'published' },
  });
  await h.db.entitlements.create({
    data: {
      creator_id: c.id,
      user_id: buyer.user.id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'subscription',
      source_id: randomUUID(),
    },
  });
  expect((await quote()).json().total.amount_minor).toBe(1530);
});
