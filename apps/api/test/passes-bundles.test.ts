import { randomUUID } from 'node:crypto';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

const HOUR = 3600_000;
let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
const newEmail = () => `paket${++count}@example.com`;
const price = (amount_minor: number) => ({
  currency: 'CHF',
  model: 'fixed',
  amount_minor,
  billing_interval: 'once',
});

/** Creator mit eingerichteter Auszahlung, der alles über die API anlegt. */
async function creator() {
  const handle = `paket${++count}`;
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
  await h.db.themes.create({ data: { creator_id: id } });
  await h.db.creator_features.createMany({
    data: ['posts', 'shop'].map((feature) => ({ creator_id: id, feature, enabled: true })),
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
  const client = await h.signIn(owner.email!);
  const send = async (method: 'POST' | 'PATCH' | 'PUT', path: string, body: object) => {
    const answer = await client.request(method, `/v1${path}`, body);
    expect(answer.statusCode, answer.body).toBeLessThan(300);
    return answer.json();
  };
  async function post(sales_rules: object = {}, access: object[] = [{ kind: 'purchase' }]) {
    const made = await send('POST', '/posts', {
      type: 'text',
      title: `Werkstatt ${++count}`,
      blocks: [{ kind: 'paragraph', content: { text: 'Geheim' } }],
      access,
      prices: [price(1000)],
      sales_rules,
    });
    return send('POST', `/posts/${made.id}/publish`, {}) as Promise<{ id: string; slug: string }>;
  }
  /** Produkt mit Schlüsseln, denn dafür braucht es keine Datei. */
  async function product(name: string, keys: string[]) {
    const { id } = await send('POST', '/products', { kind: 'license_key', name, prices: [price(1000)] });
    await send('POST', `/products/${id}/license-keys`, { keys });
    await send('PATCH', `/products/${id}`, { status: 'published' });
    return id as string;
  }
  return { id, handle, client, send, post, product };
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Client = Pick<ReturnType<Harness['browser']>, 'request'>;

const buy = (client: Client, c: Creator, item: object, more: object = {}) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item,
      ...more,
    },
    { 'idempotency-key': randomUUID() },
  );
async function pay(client: Client, c: Creator, item: object) {
  const made = await buy(client, c, item);
  expect(made.statusCode, made.body).toBe(201);
  const { order_id, checkout_token } = made.json();
  await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
  return { order_id: order_id as string, checkout_token: checkout_token as string };
}
const get = async (client: Client, path: string) => {
  const answer = await client.request('GET', `/v1${path}`);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json();
};
const site = (client: Client, c: Creator) => get(client, `/creators/${c.handle}`);

describe('Zeitpass (E-8)', () => {
  it('öffnet alle Beiträge bis auf ausgenommene, und nur für seine Dauer', async () => {
    const c = await creator();
    const inside = await c.post();
    const outside = await c.post({ in_pass: false });
    const pass = await c.send('PUT', '/passes/24', { status: 'published', prices: [price(500)] });
    const fan = await h.signIn(newEmail());
    expect(await site(fan, c)).toMatchObject({
      passes: [{ id: pass.id, hours: 24, prices: [{ amount_minor: 500 }] }],
      pass_ends_at: null,
    });
    const open = async () => {
      const { items } = await get(fan, `/creators/${c.handle}/posts`);
      return items
        .filter((post: { has_access: boolean }) => post.has_access)
        .map((post: { id: string }) => post.id);
    };
    expect(await open()).toEqual([]);
    const { items } = await get(fan, `/creators/${c.handle}/posts`);
    expect(
      Object.fromEntries(
        items.map((post: { id: string; locked: { in_pass: boolean } }) => [post.id, post.locked.in_pass]),
      ),
    ).toEqual({ [inside.id]: true, [outside.id]: false });

    const { order_id } = await pay(fan, c, { kind: 'pass', id: pass.id });
    expect((await get(fan, '/orders')).items[0].items).toMatchObject([
      { kind: 'pass', label: 'Zeitpass für 24 Stunden' },
    ]);
    expect(await open()).toEqual([inside.id]);
    const { pass_ends_at } = await site(fan, c);
    expect(Math.abs(new Date(pass_ends_at).getTime() - Date.now() - 24 * HOUR)).toBeLessThan(60_000);
    const library = await get(fan, '/library');
    expect(library.items).toMatchObject([{ id: inside.id, source: 'order', ends_at: pass_ends_at }]);

    await h.db.entitlements.updateMany({
      where: { source_id: order_id },
      data: { starts_at: new Date(Date.now() - 25 * HOUR), ends_at: new Date(Date.now() - HOUR) },
    });
    expect(await open()).toEqual([]);
  });

  it('schliesst einen zweiten Zeitpass an den ersten an', async () => {
    const c = await creator();
    const [day, week] = [
      await c.send('PUT', '/passes/24', { status: 'published', prices: [price(500)] }),
      await c.send('PUT', '/passes/168', { status: 'published', prices: [price(1500)] }),
    ];
    const fan = await h.signIn(newEmail());
    await pay(fan, c, { kind: 'pass', id: day.id });
    await pay(fan, c, { kind: 'pass', id: week.id });
    const ends = new Date((await site(fan, c)).pass_ends_at).getTime();
    expect(Math.abs(ends - Date.now() - 192 * HOUR)).toBeLessThan(60_000);
  });

  it('braucht einen Preis und lässt sich ausschalten', async () => {
    const c = await creator();
    expect(code(await c.client.request('PUT', '/v1/passes/24', { status: 'published', prices: [] }))).toEqual(
      [422, 'invalid_input'],
    );
    const { id } = await c.send('PUT', '/passes/24', { status: 'published', prices: [price(500)] });
    await c.send('PUT', '/passes/24', { status: 'draft', prices: [price(500)] });
    expect((await get(c.client, '/passes')).items).toMatchObject([{ id, status: 'draft' }]);
    const fan = await h.signIn(newEmail());
    expect((await site(fan, c)).passes).toEqual([]);
    expect(code(await buy(fan, c, { kind: 'pass', id }))).toEqual([409, 'not_for_sale']);
  });
});

describe('Bundle (E-9)', () => {
  async function shop() {
    const c = await creator();
    const [first, second] = [await c.product('Pinsel', ['P-1', 'P-2']), await c.product('Farben', ['F-1'])];
    const bundle = await c.send('POST', '/bundles', {
      name: 'Alles zusammen',
      product_ids: [first, second],
      prices: [price(1500)],
      status: 'published',
    });
    return { c, first, second, bundle };
  }

  it('gibt jedes Produkt frei, mit einem Schlüssel je Produkt', async () => {
    const { c, first, second, bundle } = await shop();
    const fan = await h.signIn(newEmail());
    expect((await site(fan, c)).bundles).toMatchObject([
      { slug: 'alles-zusammen', owned: false, sold_out: false, products: [{ id: first }, { id: second }] },
    ]);
    const { order_id, checkout_token } = await pay(fan, c, { kind: 'bundle', id: bundle.id });
    expect(await get(fan, `/checkout/${checkout_token}`)).toMatchObject({
      kind: 'bundle',
      has_access: true,
      target_path: `/c/${c.handle}/bundle/alles-zusammen`,
    });
    expect((await get(fan, `/products/${first}/delivery`)).license_keys).toEqual([
      expect.stringMatching(/^P-/),
    ]);
    expect((await get(fan, `/products/${second}/delivery`)).license_keys).toEqual(['F-1']);
    expect((await get(fan, '/orders')).items[0].items).toMatchObject([
      { kind: 'bundle', label: 'Alles zusammen', license_key: null },
    ]);
    expect(await get(fan, `/creators/${c.handle}/bundles/alles-zusammen`)).toMatchObject({ owned: true });
    // Jetzt fehlt ein Schlüssel für «Farben».
    const next = await h.signIn(newEmail());
    expect(code(await buy(next, c, { kind: 'bundle', id: bundle.id }))).toEqual([409, 'product_sold_out']);
    await c.send('POST', `/products/${second}/license-keys`, { keys: ['F-2'] });
    expect(code(await buy(fan, c, { kind: 'bundle', id: bundle.id }))).toEqual([409, 'already_owned']);

    await h.db.entitlements.updateMany({
      where: { source_id: order_id },
      data: { revoked_at: new Date(), revoke_reason: 'refund' },
    });
    expect((await fan.request('GET', `/v1/products/${first}/delivery`)).statusCode).toBe(404);
  });

  it('beliefert Käufe, deren Schlüssel während der Zahlung ausgingen', async () => {
    const { c, second, bundle } = await shop();
    const [quick, slow] = [await h.signIn(newEmail()), await h.signIn(newEmail())];
    const waiting = (await buy(slow, c, { kind: 'bundle', id: bundle.id })).json();
    await pay(quick, c, { kind: 'product', id: second });
    await h.db.$transaction((tx) => completeOrder(tx, waiting.order_id, new Date()));
    const keys = async () => (await get(slow, `/products/${second}/delivery`)).license_keys;
    expect(await keys()).toEqual([]);
    await c.send('POST', `/products/${second}/license-keys`, { keys: ['F-2'] });
    expect(await keys()).toEqual(['F-2']);
  });

  it('ruht, solange ein Produkt nicht im Shop steht', async () => {
    const { c, first, second, bundle } = await shop();
    const fan = await h.signIn(newEmail());
    await c.send('PATCH', `/products/${second}`, { status: 'draft' });
    expect((await site(fan, c)).bundles).toEqual([]);
    expect(code(await buy(fan, c, { kind: 'bundle', id: bundle.id }))).toEqual([409, 'not_for_sale']);
    expect((await get(c.client, '/bundles')).items).toMatchObject([{ id: bundle.id, complete: false }]);
    // Der Name lässt sich trotzdem ändern, ein neuer Inhalt muss vollständig sein.
    await c.send('PATCH', `/bundles/${bundle.id}`, { name: 'Paket' });
    const answer = await c.client.request('PATCH', `/v1/bundles/${bundle.id}`, { product_ids: [first] });
    expect(answer.statusCode).toBe(422);
  });

  it('behält, was beim Kauf drin war', async () => {
    const { c, first, second, bundle } = await shop();
    const third = await c.product('Papier', ['X-1']);
    const fan = await h.signIn(newEmail());
    const made = (await buy(fan, c, { kind: 'bundle', id: bundle.id })).json();
    await c.send('PATCH', `/bundles/${bundle.id}`, { product_ids: [first, third] });
    await h.db.$transaction((tx) => completeOrder(tx, made.order_id, new Date()));
    const owned = await h.db.entitlements.findMany({ where: { source_id: made.order_id } });
    expect(owned.map((row) => row.resource_id).sort()).toEqual([first, second].sort());
  });
});
