import { POST_DISPLAY } from '@aera/core/post-display';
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

  it('zeigt nur geprüfte Profiladressen und erlaubt, die Verknüpfungen zu entfernen', async () => {
    const c = await creator({ published: true });
    const social_links = [{ network: 'instagram', url: 'https://www.instagram.com/mira' }];
    expect((await theme(c, { social_links })).json().social_links).toEqual(social_links);
    expect(
      (await theme(c, { social_links: [{ network: 'instagram', url: 'https://example.org/mira' }] }))
        .statusCode,
    ).toBe(422);
    expect((await c.get('/creators/' + c.handle)).theme.social_links).toEqual(social_links);
    expect((await theme(c, { social_links: [] })).json().social_links).toEqual([]);
  });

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

  it('färbt nur als SVG importierte Logos und verwirft die Farbe beim Wechsel', async () => {
    const c = await creator({ published: true });
    const logo_media_id = (await image(c)).id;
    expect((await theme(c, { logo_color: '#ffffff' })).statusCode).toBe(422);
    expect((await theme(c, { logo_is_svg: true })).statusCode).toBe(422);
    expect((await theme(c, { logo_media_id, logo_is_svg: true })).json()).toMatchObject({
      logo_color: null,
      logo_is_svg: true,
    });
    expect((await theme(c, { logo_color: 'blue' })).statusCode).toBe(422);
    expect((await theme(c, { logo_color: '#34ABCD' })).json().logo_color).toBe('#34abcd');
    expect((await c.get('/creators/' + c.handle)).theme.logo_color).toBe('#34abcd');
    expect((await theme(c, { logo_media_id: (await image(c)).id })).json()).toMatchObject({
      logo_color: null,
      logo_is_svg: false,
    });
    expect((await theme(c, { logo_color: '#ffffff' })).statusCode).toBe(422);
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

  it('hält fest, wie die Beiträge stehen, und ordnet sie danach (S-4)', async () => {
    const c = await creator({ published: true });
    expect((await c.get('/creators/me/theme')).post_display).toEqual(POST_DISPLAY);
    const post_display = { ...POST_DISPLAY, view: 'gallery', columns: 4, details: ['date'], sort: 'popular' };
    expect((await theme(c, { post_display })).json().post_display).toEqual(post_display);
    const visitor = h.browser();
    const page = await visitor.request('GET', `/v1/creators/${c.handle}`);
    expect(page.json().theme.post_display).toEqual(post_display);
    for (const wrong of [{ view: 'karussell' }, { columns: 7 }, { per_page: 1000 }, { eigenes: true }])
      expect((await theme(c, { post_display: { ...POST_DISPLAY, ...wrong } })).statusCode).toBe(422);
    expect((await theme(c, { post_display: { view: 'list' } })).statusCode).toBe(422);

    // Fünf Beiträge; der dritte hat zwei Reaktionen, der erste eine, der vierte ist angepinnt.
    const made = [];
    for (const [i, slug] of ['eins', 'zwei', 'drei', 'vier', 'fuenf'].entries())
      made.push(
        await post(c, slug, 'public', {
          published_at: new Date(Date.UTC(2026, 0, i + 1)),
          ...(slug === 'vier' && { pinned_at: new Date() }),
        }),
      );
    const react = (post_id: string, emoji: string) =>
      h.db.reactions.create({ data: { creator_id: c.id, user_id: c.user.id, post_id, emoji } });
    await react(made[2]!.id, '❤️');
    await react(made[2]!.id, '🔥');
    await react(made[0]!.id, '❤️');
    const read = async (query: string) => {
      const response = await visitor.request('GET', `/v1/creators/${c.handle}/posts?${query}`);
      expect(response.statusCode).toBe(200);
      return response.json() as { items: { slug: string }[]; next_cursor: string | null };
    };
    /** Alle Seiten zu je zwei Beiträgen. */
    const all = async (sort: string) => {
      const pages: string[][] = [];
      let cursor: string | null = null;
      do {
        const next = await read(`sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
        pages.push(next.items.map((item) => item.slug));
        cursor = next.next_cursor;
      } while (cursor);
      return pages;
    };
    expect(await all('newest')).toEqual([
      ['vier', 'fuenf', 'drei'],
      ['zwei', 'eins'],
    ]);
    expect(await all('oldest')).toEqual([
      ['vier', 'eins', 'zwei'],
      ['drei', 'fuenf'],
    ]);
    expect(await all('popular')).toEqual([
      ['vier', 'drei', 'eins'],
      ['fuenf', 'zwei'],
    ]);
    // Wechselt der Creator die Reihenfolge, führt eine alte Adresse an den Anfang statt ins Leere.
    const popular = (await read('sort=popular&limit=2')).next_cursor;
    const newest = (await read('limit=2')).next_cursor;
    expect((await read(`limit=2&cursor=${popular}`)).items).toHaveLength(3);
    expect((await read(`sort=popular&limit=2&cursor=${newest}`)).items).toHaveLength(3);
    const broken = await visitor.request('GET', `/v1/creators/${c.handle}/posts?cursor=kaputt`);
    expect(broken.statusCode).toBe(400);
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

describe('Suchmaschinen (S-6)', () => {
  it('lässt umgeleitete Link-Seiten aus der Sitemap', async () => {
    const c = await creator({ published: true });
    await h.db.pages.updateMany({
      where: { creator_id: c.id, kind: 'links' },
      data: { settings: { redirect_url: 'https://example.org/' } },
    });
    const { items } = await c.get('/creators/' + c.handle + '/sitemap');
    expect(items.map((item: { path: string }) => item.path)).toEqual(['/']);
  });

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
