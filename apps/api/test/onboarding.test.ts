import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Client = Awaited<ReturnType<Harness['signIn']>>;
let count = 0;
const unique = (prefix = 'seite') => `${prefix}${++count}`;
const save = (client: Client, step: number, body: object, query = '') =>
  client.request('PUT', `/v1/onboarding/steps/${step}${query}`, body);
const first = (handle: string, birth_date = '1996-03-14') => ({ name: 'Mira Vale', handle, birth_date });
const yearsAgo = (years: number) => `${new Date().getUTCFullYear() - years}-01-01`;

async function creator(handle = unique()) {
  const client = await h.signIn(`${handle}@example.com`);
  expect((await save(client, 1, first(handle))).statusCode).toBe(200);
  const { creator_id } = (await client.request('GET', '/v1/me')).json();
  return { ...client, creatorId: creator_id as string, handle };
}
async function image(creatorId: string, userId: string, data: object = {}) {
  return h.db.media_assets.create({
    data: {
      creator_id: creatorId,
      uploaded_by: userId,
      kind: 'image',
      purpose: 'public_image',
      status: 'ready',
      file_name: 'a.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1,
      ...data,
    },
  });
}

describe('Adresse prüfen', () => {
  it('nennt den Grund und freie Vorschläge', async () => {
    const taken = await creator('mira');
    await creator('miralive');
    const check = async (handle: string, client: Pick<Client, 'request'> = h.browser()) =>
      (await client.request('GET', `/v1/handles/${handle}`)).json();

    expect(await check('Mira')).toEqual({
      handle: 'mira',
      available: false,
      reason: 'taken',
      suggestions: ['mira-offiziell', 'vonmira', 'mira-seite'],
    });
    expect(await check('admin')).toMatchObject({ available: false, reason: 'reserved' });
    expect(await check('a_b')).toMatchObject({ available: false, reason: 'invalid', suggestions: [] });
    expect(await check('noch-frei')).toMatchObject({ available: true, reason: null });
    // Die eigene Adresse darf man behalten.
    expect(await check('mira', taken)).toMatchObject({ available: true });
  });
});

describe('Schritte', () => {
  it('beginnt leer und führt bis zum Entwurf der Seite', async () => {
    const client = await h.signIn('ganz@example.com');
    expect((await client.request('GET', '/v1/onboarding')).json()).toMatchObject({
      step: 1,
      completed: false,
      name: null,
      features: expect.arrayContaining([{ key: 'courses', enabled: false, available: true }]),
      suggested_features: ['posts', 'memberships'],
    });

    expect((await save(client, 1, { ...first('ganz'), from_patreon: true })).json()).toMatchObject({
      step: 2,
      handle: 'ganz',
      birth_date: '1996-03-14',
      guardian_consent_status: 'not_required',
      from_patreon: true,
    });
    expect((await save(client, 2, { creator_types: ['music'] })).json()).toMatchObject({
      step: 3,
      suggested_features: ['posts', 'shop', 'tips'],
      suggested_price: { amount_minor: 800, currency: 'CHF' },
    });
    await save(client, 3, { features: [{ key: 'shop', enabled: false }] });
    const { creator_id } = (await client.request('GET', '/v1/me')).json();
    const cover = await image(creator_id, client.user.id, { width: 1600, height: 900 });
    expect(
      (await save(client, 4, { cover_media_id: cover.id, accent_color: '#C2452D' })).json(),
    ).toMatchObject({
      step: 5,
      accent_color: '#c2452d',
      avatar: null,
      cover: { media_id: cover.id, url: `https://aera.example/v1/images/${cover.id}/display` },
    });
    const offer = {
      kind: 'tier',
      tier_name: 'Backstage',
      monthly_price: { amount_minor: 800, currency: 'CHF' },
    };
    expect((await save(client, 5, offer)).json()).toMatchObject({ step: 6, completed: true, offer });

    const page = await h.db.creators.findUniqueOrThrow({
      where: { id: creator_id },
      include: { creator_features: true, tiers: true, themes: true },
    });
    expect(page.status).toBe('draft');
    expect(
      page.creator_features
        .filter((f) => f.enabled)
        .map((f) => f.feature)
        .sort(),
    ).toEqual(['memberships', 'posts', 'tips']);
    expect(page.creator_features).toHaveLength(8);
    expect(page.tiers).toMatchObject([{ name: 'Backstage', status: 'draft', rank: 1 }]);
    expect(await h.db.prices.findMany({ where: { creator_id } })).toMatchObject([
      { amount_minor: 800n, billing_interval: 'month' },
    ]);
    const sections = await h.db.page_sections.findMany({
      where: { creator_id, pages: { kind: 'home' } },
      orderBy: { position: 'asc' },
    });
    expect(sections.map((s) => s.kind)).toEqual(['header', 'about', 'offers', 'posts']);
    expect(await h.db.sales_settings_log.count({ where: { creator_id } })).toBe(1);

    expect(code(await save(client, 5, offer))).toEqual([409, 'onboarding_completed']);
    expect(code(await save(client, 1, first('anders')))).toEqual([409, 'onboarding_completed']);
    expect(await h.db.tiers.count({ where: { creator_id } })).toBe(1);
  });

  it('sichert Eingaben, ohne den Schritt abzuschliessen', async () => {
    const client = await creator();
    const draft = await save(client, 2, { creator_types: ['podcast'] }, '?complete=false');
    expect(draft.json()).toMatchObject({ step: 2, creator_types: ['podcast'] });
    await save(client, 2, { creator_types: ['podcast'] });
    await save(client, 3, { features: [] });
    await save(client, 4, {});
    const offer = { kind: 'tips' };
    expect((await save(client, 5, offer, '?complete=false')).json()).toMatchObject({
      step: 5,
      completed: false,
      offer,
    });
    // Zurückgehen und ändern verliert nichts und wirft den Stand nicht zurück.
    expect((await save(client, 2, { creator_types: ['writing'] })).json()).toMatchObject({ step: 5, offer });
  });

  it('behält eigene Schalter, wenn sich der Creator-Typ ändert', async () => {
    const client = await creator();
    await save(client, 2, { creator_types: ['streamer'] });
    const on = { key: 'inbox', enabled: true };
    await save(client, 3, { features: [on, { key: 'tips', enabled: true }] });
    const { features } = (await save(client, 2, { creator_types: ['music'] })).json();
    const enabled = features
      .filter((f: { enabled: boolean }) => f.enabled)
      .map((f: { key: string }) => f.key);
    expect(enabled).toEqual(['posts', 'shop', 'tips', 'inbox']);
  });

  it('lässt keinen Schritt aus', async () => {
    const fresh = await h.signIn('sprung@example.com');
    expect(code(await save(fresh, 2, { creator_types: [] }))).toEqual([409, 'step_locked']);
    const client = await creator();
    expect(code(await save(client, 4, {}))).toEqual([409, 'step_locked']);
    expect(code(await h.browser().request('GET', '/v1/onboarding'))).toEqual([401, 'unauthorized']);
  });

  it('meldet vergebene Adressen und falsche Angaben', async () => {
    const { handle } = await creator();
    const client = await h.signIn('falsch@example.com');
    expect(code(await save(client, 1, first(handle)))).toEqual([409, 'handle_taken']);
    expect(code(await save(client, 1, first('admin')))).toEqual([409, 'handle_taken']);
    // Ein gescheiterter Versuch hinterlässt nichts.
    expect((await client.request('GET', '/v1/me')).json()).toMatchObject({
      creator_id: null,
      birth_date: null,
    });
    const field = async (step: number, body: object, on: Client = client) => {
      const response = await save(on, step, body);
      expect(response.statusCode).toBe(422);
      return response.json().errors[0].field;
    };
    expect(await field(1, first('-x-'))).toBe('handle');
    expect(await field(1, first('jung', yearsAgo(15)))).toBe('birth_date');
    expect(await field(1, { ...first('leer'), name: ' ' })).toBe('name');

    const other = await creator();
    expect(await field(2, { creator_types: ['zauberer'] }, other)).toBe('creator_types.0');
    await save(other, 2, { creator_types: [] });
    await save(other, 3, { features: [] });
    expect(await field(4, { accent_color: 'rot' }, other)).toBe('accent_color');
    await save(other, 4, {});
    const tier = (amount_minor: number, currency = 'CHF') => ({
      kind: 'tier',
      tier_name: 'A',
      monthly_price: { amount_minor, currency },
    });
    expect(await field(5, tier(50), other)).toBe('monthly_price.amount_minor');
    expect(await field(5, tier(500, 'EUR'), other)).toBe('monthly_price.currency');
  });

  it('nimmt nur eigene, fertige Bilder an', async () => {
    const [a, b] = [await creator(), await creator()];
    await save(a, 2, { creator_types: [] });
    await save(a, 3, { features: [] });
    for (const id of [
      (await image(b.creatorId, b.user.id)).id,
      (await image(a.creatorId, a.user.id, { status: 'processing' })).id,
      randomUUID(),
    ]) {
      const response = await save(a, 4, { avatar_media_id: id });
      expect([response.statusCode, response.json().errors[0].field]).toEqual([422, 'avatar_media_id']);
    }
  });

  it('verlangt einen vorhandenen zweiten Faktor, bevor die Seite entsteht', async () => {
    const client = await h.signIn('passkey@example.com');
    await h.db.passkeys.create({
      data: {
        user_id: client.user.id,
        credential_id: new Uint8Array([1]),
        public_key: new Uint8Array([1]),
      },
    });
    expect(code(await save(client, 1, first('passkey')))).toEqual([403, 'mfa_required']);
    expect((await client.request('GET', '/v1/me')).json()).toMatchObject({
      creator_id: null,
      mfa_required: false,
    });
  });
});

describe('Messung', () => {
  const events = async (creator_id: string) =>
    (await h.db.onboarding_events.findMany({ where: { creator_id } }))
      .map((e) => `${e.step} ${e.event}`)
      .sort();

  it('zählt nur mit Einwilligung, auch wenn sie vor der Anmeldung kam', async () => {
    const browser = h.browser();
    const consent = { analytics: true, policy_version: '1' };
    expect((await browser.request('PUT', '/v1/privacy-consent', consent)).statusCode).toBe(204);
    const client = await h.signIn('messung@example.com', browser);
    await client.request('GET', '/v1/onboarding');
    await client.request('GET', '/v1/onboarding');
    await save(client, 1, first('messung'));
    await save(client, 2, { creator_types: [] }, '?complete=false');
    await save(client, 2, { creator_types: [] });
    const me = (await client.request('GET', '/v1/me')).json();
    expect(me.analytics_consent).toBe(true);
    expect(await events(me.creator_id)).toEqual([
      '1 completed',
      '1 entered',
      '2 completed',
      '2 entered',
      '2 saved',
      '3 entered',
    ]);

    // Widerruf löscht das Gemessene und beendet die Messung.
    await client.request('PUT', '/v1/privacy-consent', { ...consent, analytics: false });
    await save(client, 3, { features: [] });
    expect(await events(me.creator_id)).toEqual([]);
  });

  it('misst ohne Einwilligung nichts', async () => {
    const before = await h.db.onboarding_events.count();
    const client = await h.signIn('still@example.com');
    await client.request('GET', '/v1/onboarding');
    await save(client, 1, first('still'));
    expect(await h.db.onboarding_events.count()).toBe(before);
  });
});

it('richtet eine Beauty-Seite für Live Shopping ein und behält eigene Anpassungen', async () => {
  const c = await creator('beautyplan');
  const blueprint = { field: 'beauty', goal: 'stream' };
  const quick = await save(c, 2, { creator_types: [], blueprint, fast: true });
  expect(quick.json()).toMatchObject({ step: 5, blueprint, accent_color: '#a73148' });
  expect(quick.json().features).toContainEqual({ key: 'stream_tools', enabled: true, available: true });
  await save(c, 4, { accent_color: '#764315' });
  await save(c, 2, { creator_types: [], blueprint });
  expect((await save(c, 5, { kind: 'skip' })).json().completed).toBe(true);
  const creator_id = c.creatorId;
  expect(await h.db.themes.findUnique({ where: { creator_id } })).toMatchObject({
    accent_color: '#764315',
    font: 'fraunces',
    layout: 'split',
  });
  expect(
    (
      await h.db.page_sections.findMany({
        where: { creator_id, pages: { kind: 'home' } },
        orderBy: { position: 'asc' },
      })
    ).map((s) => s.kind),
  ).toEqual(['header', 'shop', 'about', 'offers', 'posts']);
});

it('ergänzt eine bestehende Seite, ohne ihre Angebote oder Gestaltung ungefragt zu ersetzen', async () => {
  const c = await creator('studioplan');
  await save(c, 2, { creator_types: ['community'] });
  await save(c, 3, { features: [] });
  await save(c, 4, { accent_color: '#9a3412' });
  await save(c, 5, { kind: 'skip' });
  const apply = (appearance: boolean) =>
    c.request('POST', '/v1/episodes/template', {
      blueprint: { goal: 'stream', field: 'travel' },
      appearance,
    });
  const creator_id = c.creatorId;
  const theme = () => h.db.themes.findUniqueOrThrow({ where: { creator_id } });
  const result = await apply(false);
  expect(result.statusCode, result.body).toBe(200);
  expect((await theme()).accent_color).toEqual('#9a3412');
  expect((await apply(true)).statusCode).toEqual(200);
  expect(await theme()).toMatchObject({ accent_color: '#00645c', layout: 'banner', font: 'newsreader' });
  const enabled = (await h.db.creator_features.findMany({ where: { creator_id, enabled: true } })).map(
    (f) => f.feature,
  );
  expect(enabled).toEqual(expect.arrayContaining(['forum', 'memberships', 'shop', 'stream_tools']));
  expect(await h.db.page_sections.count({ where: { creator_id, kind: 'shop' } })).toBe(1);
});
