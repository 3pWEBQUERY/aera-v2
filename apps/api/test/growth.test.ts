import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

let count = 0;
async function creator({ published = true } = {}) {
  const handle = `kanal${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  for (const [n, body] of [
    [1, { name: 'Mira Vale', handle, birth_date: '1996-03-14' }],
    [2, { creator_types: ['music'] }],
    [3, { features: [] }],
    [4, { accent_color: '#3b5bdb' }],
    [5, { kind: 'tier', tier_name: 'Backstage', monthly_price: { amount_minor: 500, currency: 'CHF' } }],
  ] as const)
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  if (published)
    await h.db.creators.update({ where: { id }, data: { status: 'published', published_at: new Date() } });
  const page = `https://${handle}.aera.example`;
  /** Ein Aufruf aus einem fremden Browser, so wie ihn die Seite meldet. */
  const visit = async (body: object, agent = 'Mozilla/5.0', client = h.browser()) =>
    (await client.request('POST', '/v1/visits', { handle, ...body }, { origin: page, 'user-agent': agent }))
      .statusCode;
  const numbers = async () =>
    Object.fromEntries(
      (await h.db.analytics_daily.findMany({ where: { creator_id: id } })).map((row) => [
        `${row.metric}:${row.dimension}`,
        Number(row.value),
      ]),
    );
  return { ...client, id, handle, page, visit, numbers };
}

describe('Kurzlinks (W-3)', () => {
  it('leitet mit den Angaben zur Herkunft auf die Seite und zählt die Klicks', async () => {
    const c = await creator();
    const created = await c.request('POST', '/v1/tracking-links', {
      label: 'Instagram-Profil',
      target_path: '/links',
      utm_source: ' Instagram ',
      utm_campaign: 'Album 2027',
    });
    expect(created.statusCode).toBe(201);
    const link = created.json();
    expect(link).toMatchObject({
      url: `${ORIGIN}/l/${link.code}`,
      utm_source: 'instagram',
      utm_medium: null,
      utm_campaign: 'album-2027',
      clicks: 0,
      purchases: 0,
      revenue: [],
    });

    const follow = await h.browser().request('GET', `/l/${link.code.toUpperCase()}`);
    expect(follow.statusCode).toBe(302);
    expect(follow.headers.location).toBe(
      `${c.page}/links?utm_source=instagram&utm_campaign=album-2027&l=${link.code}`,
    );
    // Die Weiterleitung allein zählt nicht, sonst zählten auch Vorschauen in Chats.
    expect(await c.numbers()).toEqual({});

    expect(await c.visit({ tracking_code: link.code, utm: { utm_source: 'instagram' } })).toBe(204);
    expect(await c.visit({ tracking_code: link.code, referrer: 'https://t.co/abc' })).toBe(204);
    // Weitergeklickt auf der Seite: ein Aufruf mehr, aber kein Klick auf den Kurzlink.
    expect(await c.visit({ tracking_code: link.code, referrer: `${c.page}/links` })).toBe(204);
    expect(await c.numbers()).toEqual({
      'page_views:': 3,
      'visits:instagram': 2,
      [`link_clicks:${link.id}`]: 2,
    });
    const list = (await c.request('GET', '/v1/tracking-links')).json();
    expect(list.items).toMatchObject([{ id: link.id, clicks: 2 }]);

    expect((await c.request('DELETE', `/v1/tracking-links/${link.id}`)).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/tracking-links')).json().items).toEqual([]);
    const later = await h.browser().request('GET', `/l/${link.code}`);
    expect(later.headers.location).toBe(`${c.page}/links?utm_source=instagram&utm_campaign=album-2027`);
    expect((await c.request('DELETE', `/v1/tracking-links/${link.id}`)).statusCode).toBe(404);
  });

  it('führt nur auf die eigene Seite und bleibt beim eigenen Creator', async () => {
    const [mine, other] = [await creator(), await creator({ published: false })];
    const add = (c: typeof mine, body: object) =>
      c.request('POST', '/v1/tracking-links', { label: 'Plakat', ...body });
    for (const target_path of ['//boese.example', 'https://boese.example', '/konto', '/beitrag/fehlt'])
      expect((await add(mine, { target_path })).statusCode).toBe(422);
    const { id, code: short } = (await add(other, {})).json();
    expect((await mine.request('DELETE', `/v1/tracking-links/${id}`)).statusCode).toBe(404);
    // Die Seite ist noch ein Entwurf.
    expect((await h.browser().request('GET', `/l/${short}`)).statusCode).toBe(404);
    expect((await h.browser().request('GET', '/l/fehlt')).statusCode).toBe(404);
    // Ein fremder Kurzlink zählt nicht auf dieser Seite.
    await mine.visit({ tracking_code: short });
    expect(await mine.numbers()).toEqual({ 'page_views:': 1, 'visits:direct': 1 });
  });

  it('rechnet Käufe und Umsatz ohne Steuer und Erstattungen zu', async () => {
    const c = await creator();
    const link = (await c.request('POST', '/v1/tracking-links', { label: 'Podcast' })).json();
    const fan = await h.signIn('kaeuferin@example.com');
    const order = await h.db.orders.create({
      data: {
        creator_id: c.id,
        user_id: fan.user.id,
        status: 'paid',
        currency: 'CHF',
        total_minor: 1081,
        tracking_link_id: link.id,
        paid_at: new Date(),
      },
    });
    const payment = await h.db.payments.create({
      data: {
        creator_id: c.id,
        user_id: fan.user.id,
        order_id: order.id,
        status: 'partially_refunded',
        method: 'card',
        currency: 'CHF',
        gross_minor: 1081,
        tax_minor: 81,
        processing_fee_minor: 60,
        platform_fee_bps: 500,
        platform_fee_minor: 50,
        creator_net_minor: 890,
        paid_at: new Date(),
      },
    });
    await h.db.refunds.create({
      data: {
        creator_id: c.id,
        payment_id: payment.id,
        amount_minor: 200,
        reason: 'requested',
        status: 'succeeded',
      },
    });
    expect((await c.request('GET', '/v1/tracking-links')).json().items).toMatchObject([
      { purchases: 1, revenue: [{ amount_minor: 800, currency: 'CHF' }] },
    ]);
  });
});

describe('Aufrufe zählen (V-8, W-3)', () => {
  it('zählt je Beitrag, auch hinter Milchglas, ohne eigene Besuche und Suchmaschinen', async () => {
    const c = await creator();
    const post = async (kind: string) => {
      const { id } = await h.db.posts.create({
        data: {
          creator_id: c.id,
          type: 'text',
          title: kind,
          slug: kind,
          status: 'published',
          published_at: new Date(),
          post_access_rules: { create: { kind } },
        },
      });
      return id;
    };
    const [open, closed] = [await post('public'), await post('follower')];
    await c.visit({ post_id: open, referrer: 'https://www.google.com/' });
    await c.visit({ post_id: closed, referrer: `${c.page}/` });
    await c.visit({ post_id: open }, 'Mozilla/5.0 (compatible; Googlebot/2.1)');
    await c.visit({ post_id: open }, 'Mozilla/5.0', c);
    const rows = await h.db.post_stats_daily.findMany({ where: { creator_id: c.id } });
    expect(rows.map((r) => [r.post_id, r.source, r.views, r.preview_views]).sort()).toEqual(
      [
        [open, 'google', 1, 0],
        [closed, 'page', 1, 1],
      ].sort(),
    );
    expect(await c.numbers()).toEqual({ 'page_views:': 2, 'visits:google': 1 });
  });

  it('fasst erfundene Kanäle zusammen und kennt keine fremden Seiten', async () => {
    const c = await creator();
    const day = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }));
    await h.db.analytics_daily.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({
        creator_id: c.id,
        day,
        metric: 'visits',
        dimension: `kanal-${i}`,
        value: 1,
      })),
    });
    await c.visit({ utm: { utm_source: 'neu' } });
    await c.visit({ utm: { utm_source: 'kanal-7' } });
    expect(await c.numbers()).toMatchObject({ 'visits:other': 1, 'visits:kanal-7': 2 });
    expect(await c.numbers()).not.toHaveProperty('visits:neu');
    expect(await c.visit({ handle: 'gibtesnicht' })).toBe(404);
    const foreign = await h
      .browser()
      .request('POST', '/v1/visits', { handle: c.handle }, { origin: 'https://boese.example' });
    expect(code(foreign)).toEqual([403, 'origin_mismatch']);
  });
});

it('zählt Social-Seitenaufrufe ohne eigene Vorschau und ohne zusätzliches Besucherprofil', async () => {
  const c = await creator();
  expect(await c.visit({ page: 'social' })).toBe(204);
  expect(await c.visit({ page: 'social' }, 'Mozilla', c)).toBe(204);
  expect(await c.numbers()).toMatchObject({ 'page_views:': 1, 'social_views:guest': 1 });
});

it('trennt Gastbesuche von Aufrufen und zählt Rückkehrer am siebten Tag nur einmal', async () => {
  const c = await creator();
  await c.visit({ page: 'social', first_in_tab: true });
  await c.visit({ page: 'social', first_in_tab: false });
  const fan = await h.signIn('sieben@example.test');
  const created = new Date(
    new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }) + 'T12:00:00Z',
  );
  created.setUTCDate(created.getUTCDate() - 7);
  const visit = () => c.visit({ page: 'social', first_in_tab: true }, 'Mozilla', fan);
  await visit();
  expect(await c.numbers()).not.toHaveProperty('social_return:day7');
  await h.db.follows.create({ data: { creator_id: c.id, user_id: fan.user.id, created_at: created } });
  await visit();
  await visit();
  expect(await c.numbers()).toMatchObject({
    'social_views:guest': 2,
    'social_visits:guest': 1,
    'social_views:signed_in': 3,
    'social_return:day7': 1,
  });
});
