import { randomUUID } from 'node:crypto';
import { endSplitsOfClosing } from '@aera/db/splits';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page, type Client } from './fans';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

const price = (amount_minor: number) => ({
  currency: 'CHF',
  model: 'fixed',
  amount_minor,
  billing_interval: 'once',
});
/** Seite mit Shop, eingerichteter Auszahlung und Produkten zu 10 Franken. */
async function creator(...names: string[]) {
  const c = await page(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'shop', enabled: true } });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  await h.db.creators.update({ where: { id: c.id }, data: { name: `Studio ${c.handle}` } });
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
  const send = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: object) => {
    const answer = await c.request(method, `/v1${path}`, body);
    expect(answer.statusCode, answer.body).toBeLessThan(300);
    return answer.body ? answer.json() : null;
  };
  const products: string[] = [];
  for (const name of names) {
    const { id } = await send('POST', '/products', { kind: 'license_key', name, prices: [price(1000)] });
    await send('POST', `/products/${id}/license-keys`, { keys: [`${name}-1`, `${name}-2`] });
    await send('PATCH', `/products/${id}`, { status: 'published' });
    products.push(id);
  }
  const offers = async () => (await send('GET', '/me/bundle-offers')).items;
  const accept = async (product_ids: string[]) => {
    const [offer] = await offers();
    return c.request('POST', `/v1/me/bundle-offers/${offer.id}/accept`, {
      product_ids,
      invited_at: offer.invited_at,
    });
  };
  return { ...c, send, products, offers, accept };
}
type Creator = Awaited<ReturnType<typeof creator>>;
const site = async (client: Client, c: Creator) =>
  (await client.request('GET', `/v1/creators/${c.handle}`)).json();
const buy = (client: Client, c: Creator, id: string, more: object = {}) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: { kind: 'bundle', id },
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      ...more,
    },
    { 'idempotency-key': randomUUID() },
  );

/** Mira verkauft ihren Pinsel zusammen mit Jons Farben, Jon bekommt 40 %. */
async function joint() {
  const [mira, jon] = [await creator('Pinsel', 'Leinwand'), await creator('Farben', 'Lack')];
  const bundle = await mira.send('POST', '/bundles', {
    name: 'Malset',
    product_ids: [mira.products[0]],
    prices: [price(1500)],
  });
  const path = `/bundles/${bundle.id}`;
  const asked = await mira.send('POST', `${path}/partners`, { to: jon.handle, share_bps: 4000 });
  return { mira, jon, bundle, path, asked, partnerPath: `${path}/partners/${asked.partners[0].id}` };
}

it('kommt erst mit der Zusage in den Shop und steht dann auf beiden Seiten', async () => {
  const { mira, jon, bundle, path, asked } = await joint();
  expect(asked).toMatchObject({
    complete: false,
    partners: [{ partner: { handle: jon.handle }, share_bps: 4000, status: 'invited', products: [] }],
  });
  expect(h.jobs.at(-1)).toEqual(['bundle_invited', asked.partners[0].id]);
  // Veröffentlichen geht schon; bis zur Zusage ruht es.
  await mira.send('PATCH', path, { status: 'published' });
  const fan = await h.signIn('malset@example.com');
  expect((await site(fan, mira)).bundles).toEqual([]);
  expect(code(await buy(fan, mira, bundle.id))).toEqual([409, 'not_for_sale']);

  expect(await jon.offers()).toMatchObject([
    {
      status: 'invited',
      changed: false,
      name: 'Malset',
      share_bps: 4000,
      seller: { handle: mira.handle },
      others: [{ name: 'Pinsel' }],
      on_sale: false,
    },
  ]);
  expect((await jon.accept([mira.products[1]!])).statusCode).toBe(422);
  expect((await jon.accept([])).statusCode).toBe(422);
  expect((await jon.accept([jon.products[0]!])).json()).toMatchObject({
    status: 'active',
    product_ids: [jon.products[0]],
    on_sale: true,
  });
  expect(h.jobs.at(-1)![0]).toBe('bundle_accepted');
  const [shown] = (await site(fan, mira)).bundles;
  expect(shown).toMatchObject({
    seller: { handle: mira.handle },
    partners: [{ handle: jon.handle, product_ids: [jon.products[0]] }],
    products: [{ id: mira.products[0] }, { id: jon.products[0] }],
  });
  expect(shown.url).toContain(`${mira.handle}.`);
  // Bei Jon steht dasselbe Bundle, verkauft wird es bei Mira.
  expect((await site(fan, jon)).bundles).toMatchObject([{ id: bundle.id, url: shown.url }]);
  await h.db.creators.update({ where: { id: jon.id }, data: { status: 'suspended' } });
  expect((await site(fan, mira)).bundles).toEqual([]);
});

it('gibt dem Fan die Produkte beider Seiten', async () => {
  const { mira, jon, bundle, path } = await joint();
  await mira.send('PATCH', path, { status: 'published' });
  await jon.accept([jon.products[0]!]);
  // Niemand kauft etwas, woran er selbst verdient.
  expect(code(await buy(jon, mira, bundle.id))).toEqual([409, 'own_page']);
  await mira.send('POST', '/promo-codes', { code: 'ZEHN', percent: 10, applies_to: 'all' });
  const fan = await h.signIn('beide@example.com');
  const refused = await buy(fan, mira, bundle.id, { promo_code: 'ZEHN' });
  expect(refused.json().errors).toMatchObject([{ field: 'promo_code', code: 'not_applicable' }]);

  const { order_id } = (await buy(fan, mira, bundle.id)).json();
  await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
  expect(await h.db.order_items.findFirst({ where: { order_id } })).toMatchObject({
    bundle_shares: { [jon.id]: 4000 },
    bundle_values: { [mira.products[0]!]: 1000, [jon.products[0]!]: 1000 },
  });
  const rights = () =>
    h.db.entitlements.findMany({ where: { source_id: order_id, revoked_at: null }, orderBy: { id: 'asc' } });
  expect((await rights()).map((row) => [row.creator_id, row.resource_id]).sort()).toEqual(
    [
      [mira.id, mira.products[0]],
      [jon.id, jon.products[0]],
    ].sort(),
  );
  expect(await h.db.follows.count({ where: { user_id: fan.user.id } })).toBe(2);
  expect(await h.db.license_keys.count({ where: { order_items: { order_id } } })).toBe(2);
  const library = (await fan.request('GET', '/v1/library?kind=product')).json().items;
  expect(library.map((item: { id: string }) => item.id).sort()).toEqual(
    [mira.products[0], jon.products[0]].sort(),
  );
  expect((await site(fan, jon)).bundles).toMatchObject([{ owned: true }]);
});

it('fragt nach einem neuen Preis nochmals und nimmt keine alte Zusage an', async () => {
  const { mira, jon, path } = await joint();
  await mira.send('PATCH', path, { status: 'published' });
  const [old] = await jon.offers();
  await jon.accept([jon.products[0]!]);
  // Name und unveränderter Preis brauchen keine neue Zusage.
  expect(await mira.send('PATCH', path, { name: 'Malset neu', prices: [price(1500)] })).toMatchObject({
    complete: true,
  });
  const jobs = h.jobs.length;
  expect(await mira.send('PATCH', path, { prices: [price(900)] })).toMatchObject({
    complete: false,
    partners: [{ status: 'invited', products: [{ name: 'Farben' }] }],
  });
  expect(h.jobs.slice(jobs)).toEqual([['bundle_changed', old.id]]);
  expect(await jon.offers()).toMatchObject([
    { status: 'invited', changed: true, product_ids: [jon.products[0]], prices: [{ amount_minor: 900 }] },
  ]);
  const late = { product_ids: [jon.products[0]], invited_at: old.invited_at };
  expect(code(await jon.request('POST', `/v1/me/bundle-offers/${old.id}/accept`, late))).toEqual([
    409,
    'offer_changed',
  ]);
  await jon.accept([jon.products[1]!]);
  expect((await mira.send('GET', '/bundles')).items).toMatchObject([
    { complete: true, partners: [{ status: 'active', products: [{ name: 'Lack' }] }] },
  ]);
});

it('kommt aus dem Shop, wenn eine Seite aussteigt', async () => {
  const { mira, jon, bundle, path, partnerPath } = await joint();
  await mira.send('PATCH', path, { status: 'published', product_ids: mira.products });
  const status = async () => (await h.db.bundles.findUniqueOrThrow({ where: { id: bundle.id } })).status;
  const leave = async () => jon.send('DELETE', `/me/bundle-offers/${(await jon.offers())[0].id}`);
  await leave();
  expect(h.jobs.at(-1)![0]).toBe('bundle_declined');
  // Abgelehnt, bevor jemand dabei war: Miras eigene Produkte gehen weiter.
  expect(await status()).toBe('published');
  await expect(mira.request('DELETE', `/v1${partnerPath}`)).resolves.toMatchObject({ statusCode: 404 });

  const invite = () => mira.send('POST', `${path}/partners`, { to: jon.handle, share_bps: 4000 });
  await invite();
  await jon.accept([jon.products[0]!]);
  await leave();
  expect(h.jobs.at(-1)![0]).toBe('bundle_ended_by_partner');
  expect(await status()).toBe('draft');
  expect(await h.db.bundle_items.count({ where: { bundle_id: bundle.id } })).toBe(2);

  const again = await invite();
  await jon.accept([jon.products[0]!]);
  await mira.send('PATCH', path, { status: 'published' });
  expect(await mira.send('DELETE', `${path}/partners/${again.partners[0].id}`)).toMatchObject({
    status: 'draft',
    partners: [],
  });
  expect(h.jobs.at(-1)![0]).toBe('bundle_ended_by_creator');

  // Löscht jemand sein Konto, endet das Bundle für beide.
  await invite();
  await jon.accept([jon.products[0]!]);
  await mira.send('PATCH', path, { status: 'published' });
  await h.db.deletion_requests.create({
    data: { user_id: jon.user.id, status: 'scheduled', execute_at: new Date(Date.now() + 86_400_000) },
  });
  await endSplitsOfClosing(h.db);
  expect([await status(), await jon.offers()]).toEqual(['draft', []]);
  await invite();
  await mira.send('DELETE', path);
  expect(await jon.offers()).toEqual([]);
});

it('prüft Partner und Anteile', async () => {
  const { mira, jon, path } = await joint();
  const eva = await creator('Kreide');
  const invite = async (to: string, share_bps: number) => {
    const answer = await mira.request('POST', `/v1${path}/partners`, { to, share_bps });
    const [error] = answer.json().errors ?? [];
    return [answer.statusCode, error?.field, error?.code];
  };
  expect(await invite('gibtesnicht', 1000)).toEqual([422, 'to', 'not_found']);
  expect(await invite(mira.handle, 1000)).toEqual([422, 'to', 'own_page']);
  expect(await invite(jon.handle, 1000)).toEqual([422, 'to', 'taken']);
  expect(await invite(eva.handle, 5100)).toEqual([422, 'share_bps', 'too_much']);
  await h.db.payout_accounts.update({ where: { creator_id: jon.id }, data: { payouts_enabled: false } });
  expect(code(await jon.accept([jon.products[0]!]))).toEqual([409, 'payout_required']);
  expect(await invite(eva.handle, 5000)).toEqual([201, undefined, undefined]);
  // Ohne eigenes Produkt lässt sich nichts veröffentlichen.
  const empty = await mira.request('PATCH', `/v1${path}`, { status: 'published', product_ids: [] });
  expect(empty.statusCode).toBe(422);
});
