import { afterAll, beforeAll, expect, it } from 'vitest';
import { fixtures, type Fixtures } from './fixtures';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
let make: Fixtures;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
  make = fixtures(h);
});
afterAll(() => h?.close());

it('legt Codes an, zeigt Einlösungen und Umsatz und beendet sie', async () => {
  const mira = await make.creator();
  const tier = await mira.tier('Backstage', 1);
  const send = (body: object) => mira.request('POST', '/v1/promo-codes', body);
  const made = await send({ code: 'neu 27', percent: 25, months: 3, applies_to: 'tier', tier_id: tier.id });
  expect(made.statusCode).toBe(201);
  expect(made.json()).toMatchObject({
    code: 'NEU27',
    percent: 25,
    months: 3,
    target_label: 'Backstage',
    status: 'active',
    redemptions: 0,
    revenue: [],
    url: expect.stringMatching(/\?rabatt=NEU27$/),
  });
  const { id } = made.json();
  expect(code(await send({ code: 'Neu27', percent: 10 }))).toEqual([409, 'promo_code_taken']);
  const wrong = async (body: object) => (await send({ code: 'X-1', percent: 10, ...body })).statusCode;
  expect(await wrong({ percent: 100 })).toBe(422);
  expect(await wrong({ code: 'a b' })).toBe(422);
  expect(await wrong({ applies_to: 'post', tier_id: tier.id })).toBe(422);
  expect(await wrong({ ends_at: new Date(0).toISOString() })).toBe(422);

  const fan = await make.fan(mira, 'Lea');
  const subscription = await make.subscribe(mira, fan.id, tier);
  await h.db.offers.create({
    data: {
      creator_id: mira.id,
      user_id: fan.id,
      kind: 'promo',
      promo_code_id: id,
      percent_off: 2500,
      duration_months: 3,
      redeemed_subscription_id: subscription,
      redeemed_at: new Date(),
    },
  });
  await h.db.payments.create({
    data: {
      creator_id: mira.id,
      user_id: fan.id,
      subscription_id: subscription,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 600,
      paid_at: new Date(),
    },
  });
  expect((await mira.get('/promo-codes')).items).toMatchObject([
    { id, redemptions: 1, revenue: [{ amount_minor: 600, currency: 'CHF' }] },
  ]);
  const change = (body: object) => mira.request('PATCH', `/v1/promo-codes/${id}`, body);
  expect((await change({ max_redemptions: 1 })).json()).toMatchObject({ status: 'used_up' });
  expect((await change({ max_redemptions: null })).json()).toMatchObject({ status: 'active' });
  expect((await change({ ends_at: new Date(0).toISOString() })).statusCode).toBe(422);

  expect((await mira.request('DELETE', `/v1/promo-codes/${id}`)).statusCode).toBe(204);
  expect((await mira.get('/promo-codes')).items).toEqual([]);
  // Danach ist der Name wieder frei.
  expect((await send({ code: 'NEU27', percent: 10 })).statusCode).toBe(201);
});

it('nimmt den Rabatt einer Stufe nicht auf eine andere mit', async () => {
  const mira = await make.creator();
  const [small, big] = [await mira.tier('Klein', 1), await mira.tier('Gross', 2)];
  await h.db.creator_features.create({
    data: { creator_id: mira.id, feature: 'memberships', enabled: true },
  });
  await h.db.prices.update({ where: { id: big.price }, data: { amount_minor: 5000 } });
  const lea = await h.signIn('lea-rabatt@example.com');
  const join = async (tier_id: string | null) => {
    await h.db.subscriptions.updateMany({
      where: { user_id: lea.user.id },
      data: { status: 'canceled', ended_at: new Date() },
    });
    const id = await make.subscribe(mira, lea.user.id, small);
    await h.db.subscriptions.update({
      where: { id },
      data: { current_period_start: new Date(), current_period_end: new Date(Date.now() + 86_400_000) },
    });
    const promo = await h.db.promo_codes.create({
      data: {
        creator_id: mira.id,
        code: tier_id ? 'KLEIN' : 'ALLE',
        percent_off: 5000,
        applies_to: tier_id ? 'tier' : 'all',
        tier_id,
      },
    });
    const offer = await h.db.offers.create({
      data: {
        creator_id: mira.id,
        user_id: lea.user.id,
        kind: 'promo',
        promo_code_id: promo.id,
        tier_id,
        percent_off: 5000,
        duration_months: 3,
        redeemed_subscription_id: id,
        redeemed_at: new Date(),
      },
    });
    const answer = await lea.request(
      'POST',
      `/v1/subscriptions/${id}/change`,
      { tier_id: big.id, price_id: big.price },
      { 'idempotency-key': crypto.randomUUID() },
    );
    expect(answer.statusCode).toBe(200);
    const ended = (await h.db.offers.findUniqueOrThrow({ where: { id: offer.id } })).ended_at !== null;
    expect(stripe.changes.at(-1)?.at(-1)).toBe(ended);
    return ended;
  };
  expect(await join(small.id)).toBe(true);
  expect(await join(null)).toBe(false);
});

it('führt befristete Aktionen ohne Code und zeigt ihren Preis auf der Seite', async () => {
  const mira = await make.creator();
  const tier = await mira.tier('Backstage', 1);
  await h.db.creator_features.create({
    data: { creator_id: mira.id, feature: 'memberships', enabled: true },
  });
  await h.db.pages.create({ data: { creator_id: mira.id, kind: 'home' } });
  await h.db.themes.create({ data: { creator_id: mira.id } });
  const send = (body: object) => mira.request('POST', '/v1/promo-codes', body);
  const ends_at = new Date(Date.now() + 86_400_000).toISOString();
  const sale = { name: 'Winteraktion', percent: 25, months: 3, applies_to: 'tier', ends_at };
  expect((await send({ ...sale, ends_at: null })).statusCode).toBe(422);
  expect((await send({ ...sale, code: 'BEIDES' })).statusCode).toBe(422);
  expect((await send({ percent: 25, ends_at })).statusCode).toBe(422);
  const made = await send(sale);
  expect(made.json()).toMatchObject({ code: null, name: 'Winteraktion', status: 'active' });
  const id = made.json().id;
  expect((await mira.request('PATCH', `/v1/promo-codes/${id}`, { ends_at: null })).statusCode).toBe(422);

  const { handle } = await h.db.creators.findUniqueOrThrow({ where: { id: mira.id } });
  const shown = async () => {
    const response = await mira.request('GET', `/v1/creators/${handle}?preview_as=follower`);
    return response.json().tiers.find((t: { id: string }) => t.id === tier.id).prices[0];
  };
  const price = await shown();
  expect(price.sale).toMatchObject({
    name: 'Winteraktion',
    amount_minor: price.amount_minor * 0.75,
    months: 3,
  });
  await mira.request('DELETE', `/v1/promo-codes/${id}`);
  expect((await shown()).sale).toBeUndefined();
});

it('bindet Geschenkcodes an ein eigenes Angebot zum Festpreis und begrenzt die Stückzahl', async () => {
  const mira = await make.creator();
  const pass = await h.db.passes.create({ data: { creator_id: mira.id, hours: 24, status: 'published' } });
  await h.db.prices.create({
    data: {
      creator_id: mira.id,
      pass_id: pass.id,
      amount_minor: 900,
      currency: 'CHF',
      billing_interval: 'once',
    },
  });
  const body = { code: 'FREITAG', percent: 100, applies_to: 'pass', pass_id: pass.id };
  const send = (args: object) => mira.request('POST', '/v1/promo-codes', { ...body, ...args });
  expect((await mira.get('/promo-codes/targets')).pass).toEqual([{ id: pass.id, hours: 24 }]);
  expect((await (await make.creator()).request('POST', '/v1/promo-codes', body)).statusCode).toBe(422);
  for (const invalid of [
    { pass_id: null },
    { code: undefined, name: 'Alle', ends_at: new Date(Date.now() + 60000).toISOString() },
    { applies_to: 'course' },
    { percent: 99 },
    { max_redemptions: null },
  ])
    expect((await send(invalid)).statusCode).toBe(422);
  const made = await send({});
  expect(made.statusCode).toBe(201);
  expect(made.json()).toMatchObject({ ...body, max_redemptions: 1, pass_hours: 24 });
  expect(
    (await mira.request('PATCH', '/v1/promo-codes/' + made.json().id, { max_redemptions: null })).statusCode,
  ).toBe(422);
});
