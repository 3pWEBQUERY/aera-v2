import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DEMO_CREATORS } from '@aera/core/demo';
import { FEATURES } from '@aera/core/onboarding';
import { seedDemo } from '../src/demo/seed';
import { seedDemoWebsites } from '../src/demo/websites';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

it('zeigt Live-Demos ohne freigeschaltete Logins oder Auszahlungen und lehnt Käufe vor dem Bezahlen ab', async () => {
  const { billing, state } = createFakeBilling();
  const live = await createHarness({ billing });
  try {
    const { storage, env } = live.app.ctx;
    const production = { ...env, NODE_ENV: 'production' as const };
    expect(await seedDemo(live.db, storage, production)).toBe(10);
    expect(await seedDemo(live.db, storage, production)).toBe(0);
    expect(await seedDemoWebsites(live.db, production)).toBe(10);
    expect(await seedDemoWebsites(live.db, production)).toBe(0);
    expect(await live.db.users.count({ where: { status: 'suspended' } })).toBe(10);
    expect(await live.db.payout_accounts.count()).toBe(0);
    const visitor = live.browser();
    const site = (await visitor.request('GET', '/v1/creators/demo-mira')).json();
    expect(site.website.site.type).toBe('classic');
    expect(site.creator.name).toBe('Mira Vale · Demo');
    expect(site.messages_enabled).toBe(true);
    expect(site.products).toHaveLength(5);
    expect(site.wishlist).toMatchObject({ enabled: true, mode: 'off', suggestions: false });
    expect(site.wishlist.items).toHaveLength(3);
    expect(site.wishlist.items[0].title).toBe('Kompakter Synthesizer');
    const base = {
      creator_id: site.creator.id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
    };
    for (const item of [
      { kind: 'product', id: site.products[0].id },
      { kind: 'tier', id: site.tiers[0].id, price_id: site.tiers[0].prices[0].id },
      { kind: 'tip', amount_minor: 500 },
      { kind: 'wish', id: site.wishlist.items[0].id, amount_minor: 1000 },
      { kind: 'booking', id: site.call_offers[0].id, start: new Date().toISOString() },
    ]) {
      const body = { ...base, item };
      expect(code(await visitor.request('POST', '/v1/checkout/quote', body))).toEqual([409, 'not_for_sale']);
      const res = await visitor.request('POST', '/v1/checkout', body, { 'idempotency-key': randomUUID() });
      expect(code(res)).toEqual([409, 'not_for_sale']);
    }
    expect(state.checkouts.size).toBe(0);
    expect(await live.db.orders.count()).toBe(0);
    expect(await live.db.bookings.count()).toBe(0);
    expect(await live.db.subscriptions.count()).toBe(0);

    // Stand vor der Einführung der Listen für ein Profil nachstellen.
    const creator_id = DEMO_CREATORS['demo-zimmer'];
    await live.db.wishes.deleteMany({ where: { creator_id } });
    await live.db.wishlist_settings.delete({ where: { creator_id } });
    await live.db.wishlist_settings.update({
      where: { creator_id: site.creator.id },
      data: { enabled: false },
    });
    const oldId = site.wishlist.items[0].id;
    await live.db.wishes.update({ where: { id: oldId }, data: { title: 'Selbst geändert' } });
    expect(await seedDemo(live.db, storage, production)).toBe(0);
    expect(await live.db.wishes.count()).toBe(30);
    expect(await live.db.wishes.count({ where: { creator_id } })).toBe(3);
    expect(await live.db.wishes.findUnique({ where: { id: oldId } })).toMatchObject({
      title: 'Selbst geändert',
    });
    expect(
      await live.db.wishlist_settings.findUnique({ where: { creator_id: site.creator.id } }),
    ).toMatchObject({ enabled: false });
    expect(await live.db.wishlist_settings.count({ where: { enabled: true } })).toBe(9);
  } finally {
    await live.close();
  }
}, 60_000);

it('rollt bei einem Fehler auch die bereits hochgeladenen Dateien zurück', async () => {
  const { storage, env } = h.app.ctx;
  const broken = {
    ...storage,
    async put(...args: Parameters<typeof storage.put>) {
      if (h.files.size === 1) throw new Error('Bucket offline');
      await storage.put(...args);
    },
  };
  await expect(seedDemo(h.db, broken, env)).rejects.toThrow('Bucket offline');
  expect(h.files.size).toBe(0);
  expect(await h.db.users.count()).toBe(0);
});

it('veröffentlicht zehn Demo-Seiten mit nutzbaren Angeboten und schützt die Mitgliederinhalte', async () => {
  const { storage, env } = h.app.ctx;
  expect(await seedDemo(h.db, storage, env)).toBe(10);
  const stored = h.files.size;
  expect(await seedDemo(h.db, storage, env)).toBe(0);
  expect(h.files.size).toBe(stored);
  expect(await h.db.creator_features.count({ where: { enabled: true } })).toBe(10 * FEATURES.length);
  expect(await h.db.payments.count()).toBe(0);
  expect(await h.db.subscriptions.count()).toBe(0);

  const original = await h.db.pages.count();
  const draft = { creator_id: DEMO_CREATORS['demo-elias'], revision: 7, draft: { title: 'Eigener Entwurf' } };
  await h.db.creator_websites.create({ data: draft });
  expect(await seedDemoWebsites(h.db, env)).toBe(9);
  expect(await h.db.creator_websites.findUnique({ where: { creator_id: draft.creator_id } })).toMatchObject({
    ...draft,
    live: null,
  });
  expect(await h.db.pages.count()).toBe(original);

  const visitor = h.browser();
  const get = async (path: string, who = visitor) => {
    const res = await who.request('GET', '/v1' + path);
    expect(res.statusCode, path).toBe(200);
    return res.json();
  };
  const found = await get('/creators?query=demo-&limit=24');
  expect(found.items).toHaveLength(10);
  const pictures = new Set<string>();
  const designs = new Set<string>();
  for (const { handle } of found.items) {
    const site = await get('/creators/' + handle);
    if (handle !== 'demo-elias') {
      const design = site.website.site;
      designs.add(design.type);
      expect(design.pages[0].blocks[0]).toMatchObject({ kind: 'hero', img: site.creator.cover.media_id });
      expect(design.pages[0].blocks).toContainEqual(expect.objectContaining({ kind: 'wishlist' }));
    }
    expect(site).toMatchObject({
      member_count: 1,
      post_count: 6,
      tips_enabled: true,
      forum_enabled: true,
      chat_enabled: true,
      messages_enabled: true,
      courses: [{ lesson_count: 3 }],
      group_offers: [{ seats_left: 3 }],
    });
    expect(site.wishlist.items).toHaveLength(3);
    expect(site.wishlist.items.some((w: { collective: boolean }) => w.collective)).toBe(true);
    for (const wish of site.wishlist.items) {
      expect(wish).toMatchObject({ currency: 'CHF', raised_minor: 0, reserved_minor: 0, archived: false });
      expect(wish.target_minor).toBeGreaterThanOrEqual(1000);
      expect(wish.description.length).toBeGreaterThan(30);
      pictures.add(wish.image.media_id);
      expect(
        (await visitor.request('GET', '/v1/images/' + wish.image.media_id + '/display')).statusCode,
      ).toBe(200);
    }
    expect(site.tiers).toHaveLength(3);
    expect(site.passes).toHaveLength(2);
    expect(site.bundles).toHaveLength(1);
    expect(site.request_offers).toHaveLength(1);
    expect(site.call_offers).toHaveLength(1);
    expect(site.products.map((p: { kind: string }) => p.kind).sort()).toEqual([
      'custom',
      'file',
      'file_bundle',
      'license_key',
      'physical',
    ]);
    expect(site.products.every((p: { sold_out: boolean }) => !p.sold_out)).toBe(true);
    expect((await get('/creators/' + handle + '/posts')).items).toHaveLength(6);
  }

  expect(pictures.size).toBe(30);
  expect(designs.size).toBe(9);
  const { items } = await get('/creators/demo-mira/posts');
  expect(items[0]).toMatchObject({ pinned: true, has_access: true, comment_count: 1 });
  expect(items[0].media).toMatchObject([{ kind: 'image' }, { kind: 'audio' }]);
  expect(items[1]).toMatchObject({ has_access: false, blocks: [], media: [] });
  const image = '/v1/images/' + items[1].locked.blurred_images[0].media_id;
  expect((await visitor.request('GET', image + '/display')).statusCode).toBe(404);
  expect((await visitor.request('GET', image + '/blur')).statusCode).toBe(200);
  const member = await h.signIn('demo-yuna@example.test');
  const posts = await get('/creators/demo-mira/posts', member);
  expect(posts.items.every((p: { has_access: boolean }) => p.has_access)).toBe(true);
  expect((await member.request('GET', image + '/display')).statusCode).toBe(200);
  expect((await get('/library/podcasts', member)).items).toMatchObject([
    { creator: { handle: 'demo-mira' }, episodes: 1 },
  ]);
}, 60_000);
