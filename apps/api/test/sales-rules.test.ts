import { randomUUID } from 'node:crypto';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

const DAY = 24 * 3600_000;
let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
const newEmail = () => `regel${++count}@example.com`;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

/** Creator mit zwei Stufen; `write` legt über die API einen Beitrag zu CHF 10 an. */
async function creator() {
  const handle = `regeln${++count}`;
  const owner = await h.db.users.create({ data: { email: `${handle}@example.com` } });
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
    },
  });
  await h.db.pages.create({ data: { creator_id: id, kind: 'home' } });
  await h.db.creator_features.createMany({
    data: ['posts', 'memberships'].map((feature) => ({ creator_id: id, feature, enabled: true })),
  });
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
  const [low, high] = await Promise.all(
    [1, 2].map((rank) =>
      h.db.tiers.create({ data: { creator_id: id, name: `Stufe ${rank}`, rank, status: 'published' } }),
    ),
  );
  const client = await h.signIn(owner.email!);
  const price = { currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' };
  const write = (sales_rules: object, more: object = {}) =>
    client.request('POST', '/v1/posts', {
      type: 'text',
      title: 'Werkstatt',
      blocks: [{ kind: 'paragraph', content: { text: 'Geheim' } }],
      access: [{ kind: 'purchase' }],
      prices: [price],
      sales_rules,
      ...more,
    });
  async function publish(sales_rules: object, more: object = {}) {
    const made = await write(sales_rules, more);
    expect(made.statusCode, made.body).toBe(201);
    const post = await client.request('POST', `/v1/posts/${made.json().id}/publish`, {});
    expect(post.statusCode, post.body).toBe(200);
    return post.json() as { id: string; slug: string };
  }
  return { id, handle, client, low: low!, high: high!, write, publish };
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Client = Pick<ReturnType<Harness['browser']>, 'request'>;

const body = (c: Creator, post: { id: string }, item: object = {}) => ({
  creator_id: c.id,
  currency: 'CHF',
  age_confirmed: true,
  withdrawal_waiver: true,
  item: { kind: 'post', id: post.id, ...item },
});
const buy = (client: Client, c: Creator, post: { id: string }, more: object = {}, item: object = {}) =>
  client.request(
    'POST',
    '/v1/checkout',
    { ...body(c, post, item), ...more },
    { 'idempotency-key': randomUUID() },
  );
const quote = async (client: Client, c: Creator, post: { id: string }, more: object = {}) =>
  (await client.request('POST', '/v1/checkout/quote', { ...body(c, post), ...more })).json();
const view = async (client: Client, c: Creator) => {
  const answer = await client.request('GET', `/v1/creators/${c.handle}/posts`);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json().items[0];
};
const pay = async (
  client: Client,
  c: Creator,
  post: { id: string },
  more: object = {},
  item: object = {},
) => {
  const made = await buy(client, c, post, more, item);
  expect(made.statusCode, made.body).toBe(201);
  await h.db.$transaction((tx) => completeOrder(tx, made.json().order_id, new Date()));
  return made.json();
};
const joinTier = (c: Creator, user_id: string, tier: { id: string }) =>
  h.db.entitlements.create({
    data: { creator_id: c.id, user_id, resource_type: 'tier', resource_id: tier.id, source_type: 'manual' },
  });

describe('Mitgliederpreis (V-9)', () => {
  it('gilt nur für Mitglieder der Stufe und steht auf Seite und Kasse', async () => {
    const c = await creator();
    const post = await c.publish(
      { member_prices: [{ tier_id: c.low.id, percent_off: 50 }] },
      { access: [{ kind: 'purchase' }, { kind: 'tier', tier_id: c.high.id }] },
    );
    const [plain, member, insider] = [
      await h.signIn(newEmail()),
      await h.signIn(newEmail()),
      await h.signIn(newEmail()),
    ];
    await joinTier(c, member.user.id, c.low);
    await joinTier(c, insider.user.id, c.high);
    expect((await view(plain, c)).locked.cheapest_offer.price.sale).toBeUndefined();
    expect((await view(member, c)).locked.cheapest_offer.price.sale).toEqual({
      name: 'Preis für Mitglieder',
      amount_minor: 500,
      ends_at: null,
      months: null,
      left: null,
    });
    expect((await view(insider, c)).has_access).toBe(true);
    expect((await quote(plain, c, post)).total.amount_minor).toBe(1000);
    expect(await quote(member, c, post)).toMatchObject({
      total: { amount_minor: 500 },
      sale: { name: 'Preis für Mitglieder', ends_at: null },
    });
    const made = await pay(member, c, post);
    expect(made.total.amount_minor).toBe(500);
    expect(await h.db.orders.findUnique({ where: { id: made.order_id } })).toMatchObject({
      discount_minor: 500n,
      promo_code_id: null,
    });
  });
});

describe('Zeitregeln (V-10)', () => {
  it('öffnet den Beitrag nach N Tagen für alle', async () => {
    const c = await creator();
    const draft = (await c.write({ free_after_days: 14 })).json();
    // Ein Entwurf hat noch kein Datum und ist nicht offen.
    expect(await h.db.post_access_rules.count({ where: { post_id: draft.id } })).toBe(1);
    const post = (await c.client.request('POST', `/v1/posts/${draft.id}/publish`, {})).json();
    expect(post.access).toEqual([{ kind: 'purchase', tier_id: null, available_from: null }]);
    const guest = h.browser();
    const seen = await view(guest, c);
    expect(seen.has_access).toBe(false);
    expect(seen.locked.opens.kind).toBe('public');
    expect(Math.round((Date.parse(seen.locked.opens.at) - Date.now()) / DAY)).toBe(14);

    // Später gespeichert bleibt das Datum, ausgeschaltet verschwindet es.
    await c.client.request('PATCH', `/v1/posts/${post.id}`, { title: 'Neu', access: [{ kind: 'purchase' }] });
    expect((await view(guest, c)).locked.opens.at).toBe(seen.locked.opens.at);
    await c.client.request('PATCH', `/v1/posts/${post.id}`, { sales_rules: {} });
    expect((await view(guest, c)).locked.opens).toBeNull();

    await c.client.request('PATCH', `/v1/posts/${post.id}`, { sales_rules: { free_after_days: 14 } });
    await h.db.posts.update({
      where: { id: post.id },
      data: { published_at: new Date(Date.now() - 15 * DAY) },
    });
    const kept = await c.client.request('PATCH', `/v1/posts/${post.id}`, {
      access: [{ kind: 'purchase' }],
      sales_rules: { free_after_days: 14 },
    });
    expect(kept.statusCode, kept.body).toBe(200);
    expect(kept.json().prices).toHaveLength(1);
    expect((await view(guest, c)).has_access).toBe(true);
  });

  it('zählt bei einem geplanten Beitrag ab dem geplanten Zeitpunkt', async () => {
    const c = await creator();
    const { id } = (await c.write({ free_after_days: 3 })).json();
    const publish_at = inDays(2);
    await c.client.request('POST', `/v1/posts/${id}/publish`, { publish_at });
    const rule = () => h.db.post_access_rules.findFirst({ where: { post_id: id, kind: 'public' } });
    expect((await rule())!.available_from!.getTime()).toBe(Date.parse(publish_at) + 3 * DAY);
    await c.client.request('POST', `/v1/posts/${id}/unschedule`);
    expect(await rule()).toBeNull();
  });

  it('nimmt den Einführungspreis bis zu seinem Ende und verkauft nach dem Angebot nichts mehr', async () => {
    const c = await creator();
    const post = await c.publish({
      intro_price: { amount_minor: 600, ends_at: inDays(2) },
      offer_ends_at: inDays(5),
    });
    const guest = h.browser();
    expect(await view(guest, c)).toMatchObject({
      offer: { state: 'open', left: null, access_hours: null, giftable: true },
      locked: {
        cheapest_offer: {
          price: { amount_minor: 1000, sale: { name: 'Einführungspreis', amount_minor: 600 } },
        },
      },
    });
    expect((await quote(guest, c, post)).total.amount_minor).toBe(600);
    const set = (sales_rules: object) => h.db.posts.update({ where: { id: post.id }, data: { sales_rules } });
    await set({ intro_price: { amount_minor: 600, ends_at: inDays(-1) } });
    expect((await quote(guest, c, post)).total.amount_minor).toBe(1000);
    await set({ offer_ends_at: inDays(-1) });
    expect(await view(guest, c)).toMatchObject({
      offer: { state: 'ended' },
      locked: { cheapest_offer: null },
    });
    expect(code(await buy(guest, c, post, { email: newEmail() }))).toEqual([409, 'offer_ended']);
  });
});

describe('Mengenregeln (V-11)', () => {
  it('verkauft nie mehr als die Stückzahl, auch wenn zwei gleichzeitig kaufen', async () => {
    const c = await creator();
    const post = await c.publish({ quantity: 1 });
    expect((await view(h.browser(), c)).offer).toMatchObject({ state: 'open', left: 1 });
    const answers = await Promise.all([1, 2].map(() => buy(h.browser(), c, post, { email: newEmail() })));
    expect(answers.map((a) => a.statusCode).sort()).toEqual([201, 409]);
    expect(code(answers.find((a) => a.statusCode === 409)!)).toEqual([409, 'post_sold_out']);
    expect(await view(h.browser(), c)).toMatchObject({
      offer: { state: 'sold_out', left: 0 },
      locked: { cheapest_offer: null },
    });
    // Läuft die Zahlung ab, ist das Stück wieder frei.
    await h.db.orders.updateMany({ where: { creator_id: c.id }, data: { status: 'expired' } });
    expect((await view(h.browser(), c)).offer.left).toBe(1);
  });

  it('gibt den ersten Käufern ihren Preis', async () => {
    const c = await creator();
    const post = await c.publish({ first_buyers: { count: 2, amount_minor: 300 } });
    const sale = async () => (await view(h.browser(), c)).locked.cheapest_offer.price.sale;
    expect(await sale()).toMatchObject({ name: 'Preis für die ersten 2', amount_minor: 300, left: 2 });
    const paid = [];
    for (let i = 0; i < 3; i++)
      paid.push((await pay(h.browser(), c, post, { email: newEmail() })).total.amount_minor);
    expect(paid).toEqual([300, 300, 1000]);
    expect(await sale()).toBeUndefined();
  });
});

describe('Miete (V-12)', () => {
  it('endet von selbst, danach lässt sich der Beitrag nochmals leihen', async () => {
    const c = await creator();
    const post = await c.publish({ access_hours: 48 });
    const fan = await h.signIn(newEmail());
    expect((await view(fan, c)).locked.cheapest_offer.action_label).toBe('Leihen');
    expect((await quote(fan, c, post)).access_hours).toBe(48);
    const { order_id } = await pay(fan, c, post);
    const seen = await view(fan, c);
    expect(seen).toMatchObject({ has_access: true, access_reason: 'purchase' });
    expect(Math.round((Date.parse(seen.access_ends_at) - Date.now()) / 3600_000)).toBe(48);
    expect(code(await buy(fan, c, post))).toEqual([409, 'already_owned']);
    await h.db.entitlements.updateMany({ where: { source_id: order_id }, data: { ends_at: new Date() } });
    expect((await view(fan, c)).has_access).toBe(false);
    // Eine Änderung gilt nur für neue Käufe.
    await c.client.request('PATCH', `/v1/posts/${post.id}`, { sales_rules: {} });
    await pay(fan, c, post);
    expect(await view(fan, c)).toMatchObject({ has_access: true, access_ends_at: null });
  });
});

describe('Schalter (V-14)', () => {
  it('lässt Rabattcodes und Aktionen nicht zu', async () => {
    const c = await creator();
    const post = await c.publish({ discounts_allowed: false });
    await h.db.promo_codes.create({ data: { creator_id: c.id, code: 'HALB', percent_off: 5000 } });
    await h.db.promo_codes.create({
      data: { creator_id: c.id, name: 'Winter', percent_off: 2000, ends_at: new Date(Date.now() + DAY) },
    });
    expect((await view(h.browser(), c)).locked.cheapest_offer.price.sale).toBeUndefined();
    expect((await quote(h.browser(), c, post)).total.amount_minor).toBe(1000);
    const refused = await quote(h.browser(), c, post, { promo_code: 'HALB' });
    expect(refused.errors[0].code).toBe('not_applicable');
  });

  it('verschenkt einen Beitrag, wenn der Creator es erlaubt', async () => {
    const c = await creator();
    const post = await c.publish({
      access_hours: 168,
      quantity: 2,
      first_buyers: { count: 5, amount_minor: 100 },
    });
    const giver = h.browser();
    const made = await pay(
      giver,
      c,
      post,
      { email: newEmail(), withdrawal_waiver: false },
      { kind: 'gift', sender_name: 'Lea' },
    );
    expect(made.total.amount_minor).toBe(1000);
    expect((await view(giver, c)).has_access).toBe(false);
    expect((await view(giver, c)).offer.left).toBe(1);
    const { gift_code } = (await giver.request('GET', `/v1/checkout/${made.checkout_token}`)).json();
    const seen = (await h.browser().request('GET', `/v1/gifts/${gift_code}`)).json();
    expect(seen).toMatchObject({
      kind: 'post',
      name: 'Werkstatt',
      months: null,
      access_hours: 168,
      target_path: `/beitrag/${post.slug}`,
    });
    const tom = await h.signIn(newEmail());
    const redeem = () => tom.request('POST', `/v1/gifts/${gift_code}/redeem`);
    expect((await redeem()).json()).toMatchObject({ status: 'redeemed', mine: true });
    expect(await view(tom, c)).toMatchObject({ has_access: true, access_reason: 'purchase' });
    // Was verschenkt ist, bleibt erhalten.
    expect(code(await c.client.request('DELETE', `/v1/posts/${post.id}`))[0]).toBe(409);

    await c.client.request('PATCH', `/v1/posts/${post.id}`, { sales_rules: { giftable: false } });
    expect(code(await buy(giver, c, post, {}, { kind: 'gift' }))).toEqual([409, 'not_for_sale']);
  });

  it('lässt nur Käufer und Mitglieder kommentieren, mitlesen dürfen alle mit Zugang', async () => {
    const c = await creator();
    const post = await c.publish(
      { comments_buyers_only: true },
      { access: [{ kind: 'follower' }, { kind: 'purchase' }] },
    );
    const fan = await h.signIn(newEmail());
    await h.db.follows.create({ data: { creator_id: c.id, user_id: fan.user.id, source: 'page' } });
    const comments = `/v1/posts/${post.id}/comments`;
    const write = (client: Client) => client.request('POST', comments, { body: 'Hallo', author_name: 'Lea' });
    expect((await fan.request('GET', comments)).json().viewer.may_write).toBe(false);
    expect(code(await write(fan))).toEqual([403, 'comments_buyers_only']);
    await h.db.entitlements.create({
      data: {
        creator_id: c.id,
        user_id: fan.user.id,
        resource_type: 'post',
        resource_id: post.id,
        source_type: 'manual',
      },
    });
    expect((await write(fan)).statusCode).toBe(201);
    expect((await write(c.client)).statusCode).toBe(201);
    expect((await fan.request('GET', comments)).json().viewer.may_write).toBe(true);
  });
});

describe('Prüfung der Regeln', () => {
  it('weist Widersprüche zurück und lässt weg, was nichts bewirkt', async () => {
    const c = await creator();
    const refused = async (rules: object, more: object = {}) => {
      const answer = await c.write(rules, more);
      expect(answer.statusCode, answer.body).toBe(422);
      return answer.json().errors[0].code;
    };
    expect(await refused({ intro_price: { amount_minor: 1000, ends_at: inDays(1) } })).toBe('not_lower');
    expect(await refused({ intro_price: { amount_minor: 500, ends_at: inDays(-1) } })).toBe('past');
    expect(await refused({ offer_ends_at: inDays(-1) })).toBe('past');
    expect(await refused({ later_price: { after_days: 3, amount_minor: 1000 } })).toBe('same_price');
    expect(await refused({ member_prices: [{ tier_id: randomUUID(), percent_off: 20 }] })).toBe('not_found');

    const free = (
      await c.write(
        { quantity: 3, first_buyers: { count: 1, amount_minor: 200 } },
        {
          prices: [
            { currency: 'CHF', model: 'pay_what_you_want', amount_minor: 1000, billing_interval: 'once' },
          ],
        },
      )
    ).json();
    expect(free.sales_rules).toMatchObject({ quantity: 3, first_buyers: null });
    const open = (
      await c.write({ quantity: 3, free_after_days: 2 }, { access: [{ kind: 'public' }] })
    ).json();
    expect(open.sales_rules).toMatchObject({ quantity: null, free_after_days: null });
  });

  it('kommt auch aus einer Vorlage, dort ohne festes Datum', async () => {
    const c = await creator();
    const template = (sales_rules: object) =>
      c.client.request('POST', '/v1/pricing-templates', {
        name: `Vorlage ${++count}`,
        access: [{ kind: 'purchase' }],
        prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 900, billing_interval: 'once' }],
        sales_rules,
      });
    expect((await template({ offer_ends_at: inDays(3) })).statusCode).toBe(422);
    const { id } = (await template({ later_price: { after_days: 7, amount_minor: 500 } })).json();
    const post = (await c.write({})).json();
    const done = await c.client.request('PATCH', '/v1/posts', {
      post_ids: [post.id],
      pricing_template_id: id,
    });
    expect(done.json()).toEqual({ updated: 1, failed: [] });
    const draft = (await c.client.request('GET', `/v1/posts/${post.id}/draft`)).json();
    expect(draft.sales_rules.later_price).toEqual({ after_days: 7, amount_minor: 500 });
  });
});

it('unterscheidet Miete, passende Stufe, Zeitpass und bleibenden Kauf beim selben Beitrag', async () => {
  const c = await creator();
  const post = await c.publish(
    { access_hours: 48 },
    { access: [{ kind: 'purchase' }, { kind: 'tier', tier_id: c.high.id }] },
  );
  const fan = await h.signIn(newEmail());
  const { order_id } = await pay(fan, c, post);
  const leased = await view(fan, c);
  expect(leased).toMatchObject({ has_access: true, access_reason: 'purchase' });
  expect(Math.round((Date.parse(leased.access_ends_at) - Date.now()) / 3600_000)).toBe(48);
  await joinTier(c, fan.user.id, c.low);
  expect(await view(fan, c)).toMatchObject({
    access_reason: 'purchase',
    access_ends_at: leased.access_ends_at,
  });
  const high = await joinTier(c, fan.user.id, c.high);
  expect(await view(fan, c)).toMatchObject({ access_reason: 'tier', access_ends_at: null });
  await h.db.entitlements.update({
    where: { id: high.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  expect(await view(fan, c)).toMatchObject({
    access_reason: 'purchase',
    access_ends_at: leased.access_ends_at,
  });
  await h.db.entitlements.updateMany({ where: { source_id: order_id }, data: { ends_at: new Date() } });
  expect(await view(fan, c)).toMatchObject({ has_access: false, access_reason: null });
  const pass = await h.db.passes.create({ data: { creator_id: c.id, hours: 24, status: 'published' } });
  const until = inDays(1);
  await h.db.entitlements.create({
    data: {
      creator_id: c.id,
      user_id: fan.user.id,
      resource_id: pass.id,
      resource_type: 'pass',
      source_type: 'order',
      source_id: randomUUID(),
      ends_at: until,
    },
  });
  expect(await view(fan, c)).toMatchObject({ access_reason: 'purchase', access_ends_at: until });
  await h.db.entitlements.updateMany({ where: { source_id: order_id }, data: { ends_at: null } });
  expect(await view(fan, c)).toMatchObject({ access_reason: 'purchase', access_ends_at: null });
});
