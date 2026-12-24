import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page, fan, type Client } from './fans';
import { code, createFakeBilling, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

/** Creator, der einen Beitrag zu CHF 9 und eine Stufe zu CHF 8 verkauft. */
async function creator() {
  const c = await page(h, 'public', {
    post_access_rules: { create: { kind: 'purchase' } },
    prices: undefined,
  });
  const creator_id = c.id;
  await h.db.creator_features.createMany({
    data: ['memberships', 'shop', 'tips'].map((feature) => ({ creator_id, feature, enabled: true })),
  });
  await h.db.pages.create({ data: { creator_id, kind: 'home' } });
  await h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: `acct_${c.handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const tier = await h.db.tiers.create({
    data: { creator_id, name: 'Backstage', rank: 1, status: 'published' },
  });
  const price = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'month', amount_minor: 800 },
  });
  await h.db.prices.create({
    data: { creator_id, post_id: c.postId, currency: 'CHF', billing_interval: 'once', amount_minor: 900 },
  });
  const program = (body: object) => c.request('PUT', '/v1/fan-referral-program', body);
  return { ...c, tier: { id: tier.id, price: price.id }, program };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const purchase = (c: Creator, item: object, more: object = {}) => ({
  creator_id: c.id,
  item,
  currency: 'CHF',
  age_confirmed: true,
  withdrawal_waiver: true,
  ...more,
});
const post = (c: Creator, more: object = {}) => purchase(c, { kind: 'post', id: c.postId }, more);
const buy = (client: Client, body: object, key: string = randomUUID()) =>
  client.request('POST', '/v1/checkout', body, { 'idempotency-key': key });
const mine = async (client: Client) => (await client.request('GET', '/v1/me/fan-referrals')).json().items;
const follow = (client: Client, c: Creator) =>
  client.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
/** Guthaben entsteht nur über den eigenen Link. */
async function give(c: Creator, client: Client, amount_minor: number) {
  const holder = { creator_id: c.id, user_id: client.user.id };
  await h.db.fan_referral_links.create({ data: { ...holder, code: randomUUID().slice(0, 8) } });
  await h.db.credits.create({ data: { ...holder, currency: 'CHF', amount_minor, reason: 'referral' } });
}

it('gibt jedem Follower einen Link, sobald der Creator das Programm einschaltet', async () => {
  const [c, lea] = [await creator(), await fan(h)];
  await follow(lea, c);
  expect(await mine(lea)).toEqual([]);
  expect((await c.request('GET', '/v1/fan-referral-program')).json()).toMatchObject({
    enabled: false,
    reward_kind: 'free_month',
    credit: null,
    currency: 'CHF',
  });
  expect(code(await c.program({ enabled: true, reward_kind: 'credit' }))).toEqual([422, 'invalid_input']);
  const saved = await c.program({ enabled: true, reward_kind: 'credit', credit_minor: 500 });
  expect(saved.json().credit).toEqual({ amount_minor: 500, currency: 'CHF' });

  const [item, ...more] = await mine(lea);
  expect(more).toEqual([]);
  expect(item).toMatchObject({ creator: { handle: c.handle }, reward_kind: 'credit', balance: [] });
  expect(item.url).toMatch(new RegExp(`^${ORIGIN}/e/[a-z0-9]{7}$`));
  expect((await mine(lea))[0].url).toBe(item.url);

  const path = new URL(item.url).pathname;
  const target = (await h.browser().request('GET', path)).headers.location!;
  expect(target).toBe(`https://${c.handle}.aera.example/?utm_source=fan-link&von=${path.slice(3)}`);
  expect((await h.browser().request('GET', '/e/gibtesnicht')).statusCode).toBe(404);
  const site = await h.browser().request('GET', `/v1/creators/${c.handle}`);
  expect(site.json().fan_referrals_enabled).toBe(true);

  await c.program({ enabled: false, reward_kind: 'credit', credit_minor: 500 });
  expect(await mine(lea)).toEqual([]);
});

it('merkt sich an Bestellung und Mitgliedschaft, wer empfohlen hat, aber nie sich selbst', async () => {
  const [c, lea, tom] = [await creator(), await fan(h), await fan(h, 'Tom')];
  await c.program({ enabled: true, reward_kind: 'free_month' });
  await follow(lea, c);
  const referral_code = (await mine(lea))[0].url.split('/e/')[1];
  const link = await h.db.fan_referral_links.findUniqueOrThrow({ where: { code: referral_code } });

  const id = (await buy(tom, post(c, { referral_code }))).json().order_id;
  expect(await h.db.orders.findUnique({ where: { id } })).toMatchObject({ fan_referral_link_id: link.id });
  const tier = { kind: 'tier', id: c.tier.id, price_id: c.tier.price };
  const membership = (await buy(tom, purchase(c, tier, { referral_code }))).json().subscription_id;
  expect(await h.db.subscriptions.findUnique({ where: { id: membership } })).toMatchObject({
    fan_referral_link_id: link.id,
  });
  const own = (await buy(lea, post(c, { referral_code }))).json().order_id;
  expect(await h.db.orders.findUnique({ where: { id: own } })).toMatchObject({ fan_referral_link_id: null });
});

it('zieht Guthaben in der Kasse ab, nur für Beiträge und Produkte', async () => {
  const [c, lea] = [await creator(), await fan(h)];
  await give(c, lea, 500);
  const quote = async (body: object, client: Pick<Client, 'request'> = lea) =>
    (await client.request('POST', '/v1/checkout/quote', body)).json();
  expect(await quote(post(c))).toMatchObject({
    total: { amount_minor: 400 },
    credit: { amount_minor: 500, currency: 'CHF' },
  });
  expect((await quote(post(c), h.browser())).credit).toBeNull();
  const tier = { kind: 'tier', id: c.tier.id, price_id: c.tier.price };
  expect(await quote(purchase(c, tier))).toMatchObject({ total: { amount_minor: 800 }, credit: null });

  const order = (await buy(lea, post(c))).json();
  expect(order).toMatchObject({ total: { amount_minor: 400 }, requires_payment: true });
  expect([...stripe.checkouts.values()].at(-1)).toMatchObject({ amount: 400 });
  // Ein zweiter Anlauf ersetzt den ersten und verbraucht dasselbe Guthaben.
  expect((await buy(lea, post(c))).json().total.amount_minor).toBe(400);
  expect((await mine(lea)).length).toBe(0);
});

it('schaltet ohne Zahlung frei, wenn das Guthaben alles deckt', async () => {
  const [c, lea] = [await creator(), await fan(h)];
  await give(c, lea, 1000);
  const before = stripe.checkouts.size;
  const key = randomUUID();
  const order = (await buy(lea, post(c), key)).json();
  expect(order).toMatchObject({
    client_secret: null,
    requires_payment: false,
    uses_saved_method: false,
    total: { amount_minor: 0 },
  });
  expect((await buy(lea, post(c), key)).json()).toEqual(order);
  expect(stripe.checkouts.size).toBe(before);
  expect((await lea.request('GET', `/v1/checkout/${order.checkout_token}`)).json()).toMatchObject({
    status: 'paid',
    has_access: true,
  });
  expect(code(await buy(lea, post(c)))).toEqual([409, 'already_owned']);
  expect((await mine(lea))[0]).toMatchObject({
    url: null,
    balance: [{ amount_minor: 100, currency: 'CHF' }],
  });
});

it('rechnet erst den Rabattcode, dann das Guthaben', async () => {
  const [c, lea, tom] = [await creator(), await fan(h), await fan(h, 'Tom')];
  const promo = await h.db.promo_codes.create({
    data: { creator_id: c.id, code: 'SOMMER', percent_off: 2000 },
  });
  const body = post(c, { promo_code: 'SOMMER' });
  const quote = async (client: Client) => (await client.request('POST', '/v1/checkout/quote', body)).json();
  const stored = (id: string) => h.db.orders.findUnique({ where: { id }, include: { order_items: true } });

  await give(c, lea, 500);
  expect(await quote(lea)).toMatchObject({
    total: { amount_minor: 220 },
    discount: { amount_minor: 180 },
    credit: { amount_minor: 500 },
    promo_code: 'SOMMER',
  });
  const part = (await buy(lea, body)).json();
  expect(part).toMatchObject({ total: { amount_minor: 220 }, requires_payment: true });
  expect([...stripe.checkouts.values()].at(-1)).toMatchObject({ amount: 220 });
  expect(await stored(part.order_id)).toMatchObject({
    total_minor: 220n,
    discount_minor: 180n,
    credit_minor: 500n,
    order_items: [{ amount_minor: 720n }],
  });

  // Deckt das Guthaben den Rest, ist auch der Code eingelöst.
  await give(c, tom, 1000);
  const before = stripe.checkouts.size;
  const whole = (await buy(tom, body)).json();
  expect(whole).toMatchObject({ total: { amount_minor: 0 }, requires_payment: false });
  expect(stripe.checkouts.size).toBe(before);
  expect(await stored(whole.order_id)).toMatchObject({
    status: 'paid',
    promo_code_id: promo.id,
    total_minor: 0n,
    credit_minor: 720n,
  });
  expect((await mine(tom))[0].balance).toEqual([{ amount_minor: 280, currency: 'CHF' }]);
  const tier = { kind: 'tier', id: c.tier.id, price_id: c.tier.price };
  expect(code(await buy(tom, purchase(c, tier, { promo_code: 'SOMMER' })))).toEqual([422, 'invalid_input']);
});

it('rechnet erst die Aktion, dann das Guthaben, und lässt es bei Probezeit und Geschenken stehen', async () => {
  const [c, lea] = [await creator(), await fan(h)];
  await give(c, lea, 500);
  await h.db.tiers.update({ where: { id: c.tier.id }, data: { trial_days: 7 } });
  await h.db.promo_codes.create({
    data: {
      creator_id: c.id,
      name: 'Winteraktion',
      percent_off: 2000,
      starts_at: new Date(0),
      ends_at: new Date(Date.now() + 3_600_000),
    },
  });
  const quote = async (body: object) => (await lea.request('POST', '/v1/checkout/quote', body)).json();
  expect(await quote(post(c))).toMatchObject({
    total: { amount_minor: 220 },
    discount: { amount_minor: 180 },
    credit: { amount_minor: 500 },
    sale: { name: 'Winteraktion' },
  });
  const order = (await buy(lea, post(c))).json();
  expect(order).toMatchObject({ total: { amount_minor: 220 }, requires_payment: true });
  expect([...stripe.checkouts.values()].at(-1)).toMatchObject({ amount: 220 });

  const tier = purchase(c, { kind: 'tier', id: c.tier.id, price_id: c.tier.price });
  expect(await quote(tier)).toMatchObject({
    total: { amount_minor: 0 },
    credit: null,
    trial: { days: 7, then: { amount_minor: 640 } },
  });
  expect((await buy(lea, tier)).json()).toMatchObject({ total: { amount_minor: 0 }, requires_payment: true });
  const gift = purchase(c, { kind: 'gift', id: c.tier.id, months: 3 });
  expect(await quote(gift)).toMatchObject({ total: { amount_minor: 2400 }, credit: null, discount: null });
});
