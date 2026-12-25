import { hashToken } from '@aera/core/tokens';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page, fan } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

async function creator() {
  const c = await page(h);
  const creator_id = c.id;
  await h.db.creator_features.create({ data: { creator_id, feature: 'memberships', enabled: true } });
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
  const tier = await h.db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'month', amount_minor: 800 },
  });
  const make = (more: object = {}) =>
    c.request('POST', '/v1/campaigns', {
      title: 'Früher dabei',
      offer: { kind: 'tier', id: tier.id },
      starts_at: inHours(24),
      ...more,
    });
  const change = (id: string, body: object) => c.request('PATCH', `/v1/campaigns/${id}`, body);
  const at = `/v1/creators/${c.handle}/campaigns`;
  return { ...c, tier, make, change, at };
}

it('zeigt vor dem Start nur den Countdown und danach das Angebot', async () => {
  const c = await creator();
  const made = (await c.make()).json();
  expect(made).toMatchObject({
    slug: 'frueher-dabei',
    status: 'draft',
    state: 'upcoming',
    offer: { name: 'Backstage', for_sale: false },
  });
  expect((await c.make()).json().slug).toBe('frueher-dabei-2');
  const url = `${c.at}/${made.slug}`;
  expect((await h.browser().request('GET', url)).statusCode).toBe(404);
  expect((await c.request('GET', url)).statusCode).toBe(200);

  await c.change(made.id, { status: 'published', ends_at: inHours(48) });
  const before = (await h.browser().request('GET', url)).json();
  expect(before).toMatchObject({ state: 'upcoming', offer: null, on_waitlist: false });
  const paths = (await h.browser().request('GET', `/v1/creators/${c.handle}/sitemap`)).json().items;
  expect(paths).toContainEqual(expect.objectContaining({ path: '/aktion/frueher-dabei' }));

  await c.change(made.id, { starts_at: inHours(-1) });
  // Der Name eines Entwurfs bleibt verborgen.
  expect((await h.browser().request('GET', url)).json()).toMatchObject({ state: 'live', offer: null });
  await h.db.tiers.update({ where: { id: c.tier.id }, data: { status: 'published' } });
  expect((await h.browser().request('GET', url)).json().offer).toMatchObject({
    kind: 'tier',
    name: 'Backstage',
    prices: [{ amount_minor: 800 }],
  });
  await h.db.promo_codes.create({
    data: {
      creator_id: c.id,
      name: 'Winteraktion',
      percent_off: 2000,
      starts_at: new Date(0),
      ends_at: inHours(1),
    },
  });
  expect((await h.browser().request('GET', url)).json().offer.prices).toMatchObject([
    { amount_minor: 800, sale: { name: 'Winteraktion', amount_minor: 640 } },
  ]);
  await c.change(made.id, { starts_at: inHours(-3), ends_at: inHours(-2) });
  expect((await h.browser().request('GET', url)).json()).toMatchObject({ state: 'ended', offer: null });
});

it('zeigt bei einem Beitrag den Preis nach seinen eigenen Regeln und nichts, wenn er ausverkauft ist', async () => {
  const c = await creator();
  await h.db.creator_features.createMany({
    data: [{ creator_id: c.id, feature: 'posts', enabled: true }],
    skipDuplicates: true,
  });
  await h.db.post_access_rules.deleteMany({ where: { post_id: c.postId } });
  await h.db.post_access_rules.create({
    data: { creator_id: c.id, post_id: c.postId, kind: 'purchase' },
  });
  await h.db.prices.create({
    data: {
      creator_id: c.id,
      post_id: c.postId,
      currency: 'CHF',
      billing_interval: 'once',
      amount_minor: 900,
    },
  });
  const rules = (sales_rules: object) =>
    h.db.posts.update({ where: { id: c.postId }, data: { sales_rules } });
  await rules({ intro_price: { amount_minor: 500, ends_at: inHours(5) } });
  const made = (await c.make({ offer: { kind: 'post', id: c.postId }, starts_at: inHours(-1) })).json();
  await c.change(made.id, { status: 'published' });
  const offer = async () => (await h.browser().request('GET', `${c.at}/${made.slug}`)).json().offer;
  expect((await offer()).prices).toMatchObject([{ amount_minor: 900, sale: { amount_minor: 500 } }]);
  await rules({ offer_ends_at: inHours(-1) });
  expect(await offer()).toBeNull();
});

it('prüft Zeiten, Angebot und Bild', async () => {
  const c = await creator();
  const field = async (more: object) => (await c.make(more)).json().errors[0].field;
  expect(await field({ ends_at: inHours(1) })).toBe('ends_at');
  expect(await field({ offer: { kind: 'post', id: c.postId } })).toBe('offer');
  expect(await field({ image_media_id: c.id })).toBe('image_media_id');
  const { id } = (await c.make()).json();
  expect((await c.change(id, { ends_at: inHours(2) })).statusCode).toBe(422);
});

it('nimmt Angemeldete sofort auf die Warteliste und andere nach der Bestätigung', async () => {
  const c = await creator();
  const { id, slug } = (await c.make()).json();
  await c.change(id, { status: 'published' });
  const url = `${c.at}/${slug}`;
  const list = `${url}/waitlist`;
  const lea = await fan(h);
  expect((await lea.request('POST', list, {})).json()).toEqual({ status: 'joined' });
  expect((await lea.request('GET', url)).json().on_waitlist).toBe(true);
  await lea.request('DELETE', list);
  expect((await lea.request('GET', url)).json().on_waitlist).toBe(false);

  const guest = h.browser();
  expect(code(await guest.request('POST', list, {}))).toEqual([422, 'invalid_input']);
  expect(
    code(await guest.request('POST', list, { email: 'tom@example.com' }, { 'x-aera-proof': 'x' })),
  ).toEqual([403, 'proof_missing']);
  const join = () =>
    guest.request('POST', list, { email: 'Tom@example.com' }, { 'accept-language': 'pt-BR, en;q=0.5' });
  expect((await join()).json()).toEqual({ status: 'confirm' });
  const mails = () => h.jobs.filter(([name]) => name === 'waitlist').length;
  expect(mails()).toBe(1);
  // Kurz danach kommt keine zweite E-Mail, die Antwort ist dieselbe.
  expect((await join()).json()).toEqual({ status: 'confirm' });
  expect(mails()).toBe(1);
  const count = async () => (await c.request('GET', '/v1/campaigns')).json().items[0].waitlist_count;
  expect(await count()).toBe(0);

  const entry = await h.db.waitlist_entries.findFirstOrThrow({ where: { email: 'tom@example.com' } });
  expect(entry.locale).toBe('pt');
  const setToken = () =>
    h.db.waitlist_entries.updateMany({
      where: { email: 'tom@example.com' },
      data: { confirm_token_hash: hashToken('geheimes-token') },
    });
  await setToken();
  const answer = (action: string, token = 'geheimes-token') =>
    h.browser().request('POST', `/v1/waitlist/${action}`, { token });
  expect(code(await answer('confirm', 'falsch'))).toEqual([422, 'link_invalid']);
  expect((await answer('confirm')).json()).toMatchObject({ slug, handle: c.handle });
  expect((await answer('confirm')).statusCode).toBe(200);
  expect(await count()).toBe(1);
  expect((await answer('leave')).statusCode).toBe(200);
  expect(await h.db.waitlist_entries.count({ where: { id: entry.id } })).toBe(0);

  await c.change(id, { starts_at: inHours(-1) });
  expect(code(await lea.request('POST', list, {}))).toEqual([409, 'waitlist_closed']);
  expect((await c.request('DELETE', `/v1/campaigns/${id}`)).statusCode).toBe(204);
  expect((await lea.request('GET', url)).statusCode).toBe(404);
});
