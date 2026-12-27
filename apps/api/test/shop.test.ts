import { randomUUID } from 'node:crypto';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, expect, it } from 'vitest';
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
it('verlangt ein eigenes gespeichertes Versandprofil für Waren und Auftragsarbeiten, auch im Entwurf', async () => {
  const { goods, c: other } = await fixture();
  const c = await creator();
  const config = (await other.request('GET', '/v1/shop/settings')).json().config;
  const update = (body: object) => c.request('PUT', '/v1/shop/settings', body);
  const state = async () => (await c.request('GET', '/v1/shop/settings?view=product')).json();
  const post = { name: 'Mütze', kind: 'physical', goods, prices: [CHF(1500)] };
  const custom = { ...post, kind: 'custom', goods: { ...goods, mode: 'made' } };
  expect(await state()).toEqual({ ready: false, warehouses: false });
  for (const product of [post, custom]) {
    for (const status of ['draft', 'published']) {
      const response = await c.send('POST', '', { ...product, status });
      expect(response.statusCode).toBe(422);
      expect(response.json().errors[0]).toMatchObject({ field: 'shipping', code: 'required' });
    }
  }
  expect(await h.db.products.count({ where: { creator_id: c.id } })).toBe(0);
  await c.make({ name: 'Anleitung', kind: 'file' });
  await c.make({ name: 'Lizenz', kind: 'license_key' });
  const pickup = { ...config, origin: null, rates: [{ ...config.rates[0], pickup: true }] };
  expect((await update(pickup)).statusCode).toBe(422);
  expect((await update({ ...config, rates: [{ ...config.rates[0], countries: [] }] })).statusCode).toBe(422);
  expect((await state()).ready).toBe(false);
  expect((await update({ ...pickup, pickup_info: 'Laden, jeweils 9–12 Uhr' })).statusCode).toBe(200);
  expect((await state()).ready).toBe(true);
  const draft = await c.make(post);
  const live = await c.make({ ...custom, status: 'published' });
  expect((await update({ ...config, rates: [] })).statusCode).toBe(200);
  expect((await state()).ready).toBe(false);
  expect((await c.send('POST', '', post)).statusCode).toBe(422);
  const publish = () => c.send('PATCH', '/' + draft.id, { status: 'published' });
  expect((await publish()).statusCode).toBe(422);
  expect((await c.send('PATCH', '/' + live.id, { status: 'draft' })).statusCode).toBe(200);
  expect((await update(config)).statusCode).toBe(200);
  expect((await publish()).statusCode).toBe(200);
});

it('bietet manuelle Abwicklung in allen Tarifen und begrenzt Auswertungen und Lagerorte nach Tarif', async () => {
  const { c, buy } = await fixture();
  const id = (await buy()).json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, id, new Date()));
  const read = async () => (await c.request('GET', '/v1/shop/settings')).json();
  expect(await read()).toMatchObject({ plan: { variantSales: false, warehouses: false }, sold: [] });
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
  expect(await read()).toMatchObject({ plan: { variantSales: true, warehouses: false }, sold: [{ qty: 1 }] });
  await h.db.creator_plans.update({ where: { id: plan.id }, data: { plan_code: 'business' } });
  expect((await read()).plan).toEqual({ variantSales: true, warehouses: true });
  expect(await read()).not.toHaveProperty('providers');
  expect((await c.request('GET', '/v1/shop/settings?view=product')).json()).toEqual({
    ready: true,
    warehouses: true,
  });
  expect(h.app.hasRoute({ method: 'GET', url: '/v1/shop/import' })).toBe(false);
  for (const action of ['rates', 'fulfill'])
    expect(h.app.hasRoute({ method: 'POST', url: '/v1/shop/orders/:orderId/' + action })).toBe(false);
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

it('speichert mehrere Folgen pro Creator und lässt nur eine gleichzeitig live gehen', async () => {
  const c = await creator();
  const enabled = await c.request('PATCH', '/v1/creators/me/features/stream_tools', { enabled: true });
  expect(enabled.statusCode).toBe(200);
  const { blank } = await import('@aera/core/episodes');
  const publish = async (title: string) => {
    const content = { ...blank('beauty'), title, question: 'Welche Farbe?', choices: ['Rot', 'Blau'] };
    const result = await c.request('POST', '/v1/episodes/save', { content, prior: null, publish: true });
    expect(result.statusCode, result.body).toBe(200);
    return result.json().id as string;
  };
  const control = (id: string, action: 'start' | 'end', version: number) =>
    c.request('POST', '/v1/episodes/control', { id, action, version });
  const first = await publish('Tageslook');
  const second = await publish('Abendlook');
  expect((await control(first, 'start', 1)).statusCode).toBe(200);
  expect((await control(second, 'start', 1)).statusCode).toBe(409);
  // Auch unabhängig von der Vorprüfung in der API muss PostgreSQL den zweiten Start verhindern.
  await expect(
    h.db.creator_episodes.update({ where: { id: second }, data: { started_at: new Date() } }),
  ).rejects.toMatchObject({ code: 'P2002' });
  expect((await control(first, 'end', 2)).statusCode).toBe(200);
  expect((await control(second, 'start', 1)).statusCode).toBe(200);
  const studio = await c.request('GET', '/v1/episodes/studio');
  expect(studio.json().items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: first, ended: true }),
      expect.objectContaining({ id: second, live: true }),
    ]),
  );
});

it('schützt Folgen, zählt Stimmen und berechnet den Live-Preis einer Variante bis zur Kasse', async () => {
  const { p, c, input, buy, item, buyer, goods, v } = await fixture();
  // Auch bei halben Rappen muss die Rundung der regulären Aktionspreise gelten.
  await h.db.products.update({
    where: { id: p.id },
    data: { goods: { ...goods, variants: [{ ...v, price: 1501 }] } },
  });
  const other = await creator();
  await h.db.creator_features.upsert({
    where: { creator_id_feature: { creator_id: c.id, feature: 'stream_tools' } },
    create: { creator_id: c.id, feature: 'stream_tools', enabled: true },
    update: { enabled: true },
  });
  const { blank } = await import('@aera/core/episodes');
  const content = {
    ...blank('beauty'),
    title: 'Mein Look',
    offers: [p.id],
    question: 'Welche Farbe?',
    choices: ['Rot', 'Blau'],
  };
  const send = (path: string, data: object) => c.request('POST', '/v1/episodes/' + path, data);
  const saved = await send('save', { content, prior: null, publish: false });
  expect(saved.statusCode, saved.body).toBe(200);
  const { id } = saved.json();
  const read = () => buyer.request('GET', '/v1/episodes/read?handle=' + c.handle + '&id=' + id);
  expect((await read()).statusCode).toBe(404);
  expect(
    (await other.request('POST', '/v1/episodes/save', { content, prior: { id, version: 1 }, publish: true }))
      .statusCode,
  ).toBe(404);
  expect((await send('save', { content, prior: { id, version: 1 }, publish: true })).statusCode).toBe(200);
  for (const choice of [0, 1])
    expect((await buyer.request('POST', '/v1/episodes/vote', { id, version: 2, choice })).statusCode).toBe(
      200,
    );
  expect((await read()).json().episode.votes).toEqual([0, 1]);
  expect(
    (
      await send('save', {
        content: { ...content, question: 'Neue Frage?' },
        prior: { id, version: 2 },
        publish: true,
      })
    ).statusCode,
  ).toBe(409);
  expect((await buyer.request('GET', '/v1/creators/' + c.handle + '/sitemap')).json().items).toContainEqual(
    expect.objectContaining({ path: '/serie/' + id }),
  );
  const control = (version: number, action: string, data: object = {}) =>
    send('control', { id, version, action, ...data });
  expect((await control(2, 'start')).statusCode).toBe(200);
  expect((await control(2, 'end')).statusCode).toBe(409);
  const pin = await control(3, 'pin', { offer: p.id, minutes: 15, discount: 50 });
  expect(pin.statusCode, pin.body).toBe(200);
  const signal = () => buyer.request('GET', '/v1/episodes/signal?handle=' + c.handle);
  const switchPanel = await send('panel', { id, action: 'display', version: 4, revision: 0, mode: 'poll' });
  expect(switchPanel.statusCode, switchPanel.body).toBe(200);
  const { signal: live } = (await signal()).json();
  expect(live.offer).toMatchObject({ price: 750, left: 1 });
  expect(live.url).toContain('utm_source=ovateo-live');
  const result = await buy({
    ...input,
    item: { ...item, expected: 1450 },
    utm: Object.fromEntries(new URL(live.url).searchParams),
  });
  expect(result.json().order_id, result.body).toBeTruthy();
  expect((await control(4, 'end')).statusCode).toBe(200);
  expect((await signal()).json().signal).toBeNull();
  expect((await read()).json()).toMatchObject({
    episode: { ended: true, moments: [{ id: p.id }] },
    offers: [{ price: 1501 }],
  });
  const desk = await c.request('GET', '/v1/episodes/studio');
  expect(desk.statusCode, desk.body).toBe(200);
  await h.db.payments.create({
    data: {
      order_id: result.json().order_id,
      creator_id: c.id,
      user_id: buyer.user.id,
      gross_minor: 1450,
      status: 'succeeded',
      paid_at: new Date(),
      currency: 'CHF',
      method: 'card',
    },
  });
  const totals = (await c.request('GET', '/v1/episodes/studio')).json().revenue;
  expect(totals).toEqual([
    { episode: id, id: p.id, source: 'ovateo-live', count: 1, currency: 'CHF', amount: 1450 },
  ]);
  expect((await send('save', { content, prior: { id, version: 5 }, publish: false })).statusCode).toBe(200);
  expect((await read()).statusCode).toBe(404);
  expect((await control(6, 'delete')).statusCode).toBe(200);
  expect(await h.db.episode_votes.count({ where: { episode_id: id } })).toBe(0);
});
