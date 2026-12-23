import { assignLicenseKey } from '@aera/db/license-keys';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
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
type Creator = Awaited<ReturnType<typeof creator>>;

/** Bezahlte Bestellung, wie die Kasse sie anlegt. */
async function buy(c: Creator, product_id: string, user_id: string) {
  const order = await h.db.orders.create({
    data: { creator_id: c.id, user_id, status: 'paid', currency: 'CHF', total_minor: 1200 },
  });
  const item = await h.db.order_items.create({
    data: { creator_id: c.id, order_id: order.id, kind: 'product', product_id, amount_minor: 1200 },
  });
  await h.db.entitlements.create({
    data: {
      user_id,
      creator_id: c.id,
      resource_type: 'product',
      resource_id: product_id,
      source_type: 'order',
      source_id: order.id,
    },
  });
  return { order, item };
}

describe('Dateien', () => {
  it('erscheint erst mit Datei und Preis und zeigt der Seite keine Namen', async () => {
    const c = await creator();
    const visitor = h.browser();
    const shown = async (slug: string) => visitor.request('GET', `/v1/creators/${c.handle}/products/${slug}`);
    const product = await c.make({ kind: 'file', name: 'Zeichenheft' });
    const edit = (body: object) => c.send('PATCH', `/${product.id}`, body);
    const missing = async (body: object) => (await edit(body)).json().errors[0].field;
    expect(await missing({ status: 'published' })).toBe('prices');
    expect(await missing({ status: 'published', prices: [CHF(1200)] })).toBe('file_media_ids');
    expect((await shown('zeichenheft')).statusCode).toBe(404);

    const [a, b] = [await c.file(), await c.file('Pinsel.ZIP')];
    const free = CHF(500, { model: 'pay_what_you_want', suggested_minor: 1000 });
    expect(await missing({ file_media_ids: [a, b] })).toBe('file_media_ids');
    const live = await edit({
      kind: 'file_bundle',
      name: 'Heft und Pinsel',
      file_media_ids: [b, a],
      prices: [free],
      status: 'published',
    });
    expect(live.json()).toMatchObject({
      slug: 'heft-und-pinsel',
      files: [{ id: b }, { id: a }],
      prices: [free],
      sold: false,
    });
    // Nach dem Erscheinen bleibt die Adresse, und leer werden darf das Produkt nicht.
    expect((await edit({ name: 'Heft' })).json()).toMatchObject({ slug: 'heft-und-pinsel' });
    expect(await missing({ file_media_ids: [] })).toBe('file_media_ids');

    const view = (await shown('heft-und-pinsel')).json();
    expect(view).toMatchObject({ file_count: 2, file_types: ['ZIP', 'PDF'], total_bytes: 6, owned: false });
    expect(JSON.stringify(view)).not.toMatch(/Pinsel\.ZIP|heft\.pdf/);
    const page = (await visitor.request('GET', `/v1/creators/${c.handle}`)).json();
    expect(page.products).toEqual([view]);

    await h.db.payout_accounts.update({ where: { creator_id: c.id }, data: { payouts_enabled: false } });
    expect((await shown('heft-und-pinsel')).statusCode).toBe(404);
    const preview = `/v1/creators/${c.handle}/products/heft-und-pinsel?preview_as=visitor`;
    expect((await c.request('GET', preview)).statusCode).toBe(200);
  });

  it('gibt Dateien nur an Käufer, auch nach dem Archivieren', async () => {
    const c = await creator();
    const media = await c.file();
    const product = await c.make({
      kind: 'file',
      name: 'Heft',
      file_media_ids: [media],
      prices: [CHF(1200)],
      status: 'published',
    });
    const [fan, stranger] = [
      await h.signIn(`fan${count}@example.com`),
      await h.signIn(`x${count}@example.com`),
    ];
    const link = (client: typeof fan | ReturnType<Harness['browser']>) =>
      client.request('POST', `/v1/media/${media}/link`);
    const delivery = (client: typeof fan) => client.request('GET', `/v1/products/${product.id}/delivery`);
    expect((await link(fan)).statusCode).toBe(404);
    expect((await delivery(fan)).statusCode).toBe(404);

    const { order } = await buy(c, product.id, fan.user.id);
    expect((await c.request('GET', `/v1/products/${product.id}`)).json()).toMatchObject({ sold: true });
    const owned = await fan.request('GET', `/v1/creators/${c.handle}/products/heft`);
    expect(owned.json()).toMatchObject({ owned: true });
    expect((await c.send('DELETE', `/${product.id}`)).statusCode).toBe(204);
    expect((await link(fan)).json().url).toContain('name=heft.pdf');
    expect((await delivery(fan)).json()).toMatchObject({
      name: 'Heft',
      creator: { handle: c.handle },
      files: [{ id: media }],
      license_keys: [],
    });
    for (const client of [stranger, h.browser()]) expect((await link(client)).statusCode).toBe(404);
    expect((await delivery(stranger)).statusCode).toBe(404);
    expect(code(await c.send('PATCH', `/${product.id}`, { kind: 'license_key' }))).toEqual([
      422,
      'invalid_input',
    ]);

    await h.db.entitlements.updateMany({
      where: { source_id: order.id },
      data: { revoked_at: new Date(), revoke_reason: 'refund' },
    });
    expect((await link(fan)).statusCode).toBe(404);
    expect((await delivery(fan)).statusCode).toBe(404);
  });

  it('nimmt keine fremden Dateien und keine aus Beiträgen', async () => {
    const [a, b] = [await creator(), await creator()];
    const foreign = await a.file();
    const own = await b.file();
    await h.db.media_assets.update({ where: { id: own }, data: { purpose: 'content' } });
    for (const id of [foreign, own]) {
      const made = await b.send('POST', '', { kind: 'file', name: 'x', file_media_ids: [id] });
      expect(made.json().errors[0].field).toBe('file_media_ids');
    }
    const product = await a.make({ kind: 'license_key', name: 'x' });
    for (const response of [
      await b.request('GET', `/v1/products/${product.id}`),
      await b.request('GET', `/v1/products/${product.id}/delivery`),
      await b.send('POST', `/${product.id}/license-keys`, { keys: ['A'] }),
      await b.send('DELETE', `/${product.id}/license-keys`),
    ])
      expect(response.statusCode).toBe(404);
  });
});

describe('Lizenzschlüssel', () => {
  it('vergibt jeden Schlüssel einmal und zeigt ihn nur dem Käufer', async () => {
    const c = await creator();
    const product = await c.make({ kind: 'license_key', name: 'Plugin', prices: [CHF(1200)] });
    const publish = () => c.send('PATCH', `/${product.id}`, { status: 'published' });
    expect((await publish()).json().errors[0].field).toBe('license_keys');
    const add = (keys: string[]) => c.send('POST', `/${product.id}/license-keys`, { keys });
    expect((await add(['AAA-1', 'AAA-2', 'AAA-1'])).json()).toEqual({ added: 2, duplicates: 1, left: 2 });
    expect((await add(['AAA-2'])).json()).toEqual({ added: 0, duplicates: 1, left: 2 });
    expect((await publish()).json()).toMatchObject({ license_keys_left: 2, license_keys_used: 0 });
    const stored = await h.db.license_keys.findFirstOrThrow({ where: { product_id: product.id } });
    expect(Buffer.from(stored.key_encrypted).toString()).not.toContain('AAA');

    const fans = await Promise.all([1, 2, 3].map((n) => h.signIn(`lizenz${n}@example.com`)));
    const items = [];
    for (const fan of fans) items.push((await buy(c, product.id, fan.user.id)).item);
    // Gleichzeitig, und der erste Auftrag kommt doppelt.
    const given = await Promise.all(items.map((item) => assignLicenseKey(h.db, product.id, item.id)));
    expect(given.filter(Boolean)).toHaveLength(2);
    const winners = fans.filter((_, i) => given[i]);
    expect(await assignLicenseKey(h.db, product.id, items[given.indexOf(true)]!.id)).toBe(true);
    const keys = [];
    for (const fan of winners)
      keys.push(...(await fan.request('GET', `/v1/products/${product.id}/delivery`)).json().license_keys);
    expect(keys.sort()).toEqual(['AAA-1', 'AAA-2']);

    const view = await h.browser().request('GET', `/v1/creators/${c.handle}/products/plugin`);
    expect(view.json()).toMatchObject({ sold_out: true, file_count: 0 });
    // Ausverkauft lässt sich das Produkt weiter bearbeiten.
    expect((await c.send('PATCH', `/${product.id}`, { name: 'Plugin 2' })).statusCode).toBe(200);
    // Der dritte Fan hat bezahlt und bekommt den ersten neuen Schlüssel.
    expect((await add(['AAA-3', 'AAA-4'])).json()).toEqual({ added: 2, duplicates: 0, left: 1 });
    const late = await fans[given.indexOf(false)]!.request('GET', `/v1/products/${product.id}/delivery`);
    expect(late.json().license_keys).toEqual([expect.stringMatching(/^AAA-[34]$/)]);
    expect((await c.send('DELETE', `/${product.id}/license-keys`)).statusCode).toBe(204);
    expect((await c.request('GET', `/v1/products/${product.id}`)).json()).toMatchObject({
      license_keys_left: 0,
      license_keys_used: 3,
    });
  });

  it('nimmt Schlüssel nur bei Produkten, die welche haben', async () => {
    const c = await creator();
    const product = await c.make({ kind: 'file', name: 'Heft' });
    expect(code(await c.send('POST', `/${product.id}/license-keys`, { keys: ['A'] }))).toEqual([
      409,
      'not_licensed',
    ]);
  });
});
