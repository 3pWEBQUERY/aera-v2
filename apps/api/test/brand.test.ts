import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

let count = 0;
/** Creator nach dem Onboarding, mit einer unfertigen Stufe. */
async function creator({ published = false } = {}) {
  const handle = `marke${++count}`;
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
  const get = async (path: string) => (await client.request('GET', `/v1${path}`)).json();
  return { ...client, id, handle, get, send: client.request };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const image = (c: Creator) =>
  h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'image',
      purpose: 'public_image',
      status: 'ready',
      file_name: 'logo.png',
      mime_type: 'image/png',
      size_bytes: 1,
      width: 400,
      height: 100,
    },
  });

describe('Design (S-4)', () => {
  const theme = (c: Creator, body: object) => c.send('PATCH', '/v1/creators/me/theme', body);

  it('speichert Farben, Schrift, Helligkeit und Logo und zeigt sie öffentlich', async () => {
    const c = await creator({ published: true });
    const logo = await image(c);
    const design = { background_color: '#FBF6EC', text_color: '#1c1a17', font: 'fraunces', mode: 'dark' };
    const saved = await theme(c, { ...design, logo_media_id: logo.id });
    expect(saved.json()).toMatchObject({
      ...design,
      background_color: '#fbf6ec',
      logo: { media_id: logo.id, width: 400 },
    });
    const visitor = h.browser();
    const page = await visitor.request('GET', `/v1/creators/${c.handle}`);
    expect(page.json().theme).toEqual(saved.json());
    expect((await theme(c, { logo_media_id: null })).json().logo).toBeNull();
  });

  it('nimmt nur lesbare Schrift und nur zusammen mit einem Hintergrund', async () => {
    const c = await creator();
    expect((await theme(c, { text_color: '#ff0000' })).json().text_color).toBeNull();
    expect((await theme(c, { background_color: '#ffffff', text_color: '#111111' })).statusCode).toBe(200);
    const weak = await theme(c, { text_color: '#aaaaaa' });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().errors).toMatchObject([{ field: 'text_color', code: 'low_contrast' }]);
    // Auch ein neuer Hintergrund darf die gewählte Schrift nicht unlesbar machen.
    expect((await theme(c, { background_color: '#222222' })).statusCode).toBe(422);
    expect((await theme(c, { background_color: null })).json()).toMatchObject({
      background_color: null,
      text_color: null,
    });
  });

  it('lehnt unbekannte Schriften und fremde Logos ab', async () => {
    const [c, other] = [await creator(), await creator()];
    expect((await theme(c, { font: 'comic' })).statusCode).toBe(422);
    expect((await theme(c, { logo_media_id: (await image(other)).id })).statusCode).toBe(422);
    expect((await theme(c, { logo_media_id: randomUUID() })).statusCode).toBe(422);
  });

  it('blendet den Hinweis nur im Pro-Tarif aus (S-7)', async () => {
    const c = await creator({ published: true });
    const shown = async () => (await c.get(`/creators/${c.handle}`)).show_platform_badge;
    expect(code(await theme(c, { hide_platform_badge: true }))).toEqual([403, 'plan_required']);
    expect(await shown()).toBe(true);
    await h.db.creator_plans.updateMany({ where: { creator_id: c.id }, data: { ended_at: new Date() } });
    await h.db.creator_plans.create({
      data: { creator_id: c.id, plan_code: 'pro', status: 'active', stripe_subscription_id: 'sub_1' },
    });
    expect((await theme(c, { hide_platform_badge: true })).statusCode).toBe(200);
    expect(await shown()).toBe(false);
  });
});

const post = (c: Creator, slug: string, access: string, data: object = {}) =>
  h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title: slug,
      slug,
      status: 'published',
      published_at: new Date(),
      ...data,
      post_access_rules: { create: { kind: access } },
    },
  });

describe('Link-Seite (S-5)', () => {
  it('legt sie mit der Seite an und zeigt eigene Links öffentlich', async () => {
    const c = await creator({ published: true });
    const page = await c.get('/pages/links');
    expect(page.sections.map((s: { kind: string }) => s.kind)).toEqual([
      'header',
      'links',
      'offers',
      'posts',
    ]);
    const items = [{ title: 'Neues Video', url: 'https://video.example/1' }];
    const sections = page.sections.map(({ id, kind }: { id: string; kind: string }) => ({
      id,
      kind,
      is_visible: kind !== 'posts',
      content: kind === 'links' ? { items } : {},
    }));
    expect((await c.send('PATCH', '/v1/pages/links', { sections })).statusCode).toBe(200);
    const shown = (await h.browser().request('GET', `/v1/creators/${c.handle}?page=links`)).json();
    expect(shown.page.sections).toMatchObject([
      { kind: 'header' },
      { kind: 'links', content: { items } },
      { kind: 'offers' },
    ]);
  });

  it('nimmt nur Adressen im Web und nur eigene Abschnitte', async () => {
    const c = await creator();
    const save = (kind: string, content: object, page = 'links') =>
      c.send('PATCH', `/v1/pages/${page}`, {
        sections: [
          { kind: 'header', is_visible: true, content: {} },
          { kind, is_visible: true, content },
        ],
      });
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'video.example', 'https://a@b.example/'])
      expect((await save('links', { items: [{ title: 'x', url }] })).statusCode, url).toBe(422);
    expect((await save('faq', {})).statusCode).toBe(422);
    expect((await save('links', {}, 'home')).statusCode).toBe(422);
  });
});

describe('Suchmaschinen (S-6)', () => {
  it('nennt in der Sitemap nur, was ohne Anmeldung zu sehen ist', async () => {
    const c = await creator({ published: true });
    await post(c, 'offen', 'public');
    await post(c, 'follower', 'follower');
    await post(c, 'verborgen', 'follower', { locked_visibility: 'hidden' });
    await post(c, 'entwurf', 'public', { status: 'draft', published_at: null });
    const visitor = h.browser();
    const all = (await visitor.request('GET', `/v1/creators/${c.handle}/sitemap`)).json();
    expect(all.items.map((i: { path: string }) => i.path)).toEqual([
      '/',
      '/links',
      '/beitrag/follower',
      '/beitrag/offen',
    ]);
    // Über mehrere Seiten kommt jede Adresse genau einmal.
    const paths: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const url = `/v1/creators/${c.handle}/sitemap?limit=1${cursor && `&cursor=${cursor}`}`;
      const part: { items: { path: string }[]; next_cursor: string | null } = (
        await visitor.request('GET', url)
      ).json();
      paths.push(...part.items.map((i) => i.path));
      cursor = part.next_cursor;
    }
    expect(paths).toEqual(all.items.map((i: { path: string }) => i.path));
  });

  it('nennt Produkte, sobald sie zu kaufen sind', async () => {
    const c = await creator({ published: true });
    await h.db.creator_features.upsert({
      where: { creator_id_feature: { creator_id: c.id, feature: 'shop' } },
      create: { creator_id: c.id, feature: 'shop', enabled: true },
      update: { enabled: true },
    });
    for (const [slug, status] of [
      ['heft', 'published'],
      ['entwurf', 'draft'],
    ] as const)
      await h.db.products.create({ data: { creator_id: c.id, kind: 'file', name: slug, slug, status } });
    const products = async () => {
      const { items } = (await h.browser().request('GET', `/v1/creators/${c.handle}/sitemap`)).json();
      return items
        .map((i: { path: string }) => i.path)
        .filter((path: string) => path.startsWith('/produkt/'));
    };
    expect(await products()).toEqual([]);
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
    expect(await products()).toEqual(['/produkt/heft']);
  });

  it('hat für Entwürfe keine Sitemap', async () => {
    const c = await creator();
    expect((await c.request('GET', `/v1/creators/${c.handle}/sitemap`)).statusCode).toBe(404);
  });
});
