import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRequirements, type Payouts, type PayoutStatus } from '../src/lib/payouts';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
let stripe: PayoutStatus = { active: false, requirements: ['Bankkonto'] };
const created: object[] = [];
const intervals: string[][] = [];
const payouts: Payouts = {
  async createAccount(input) {
    created.push(input);
    return input.holder === 'guardian' ? `acct_guardian_${input.creatorId}` : `acct_${input.creatorId}`;
  },
  onboardingUrl: async (id, holder) => `https://connect.stripe.com/setup/${holder}/${id}`,
  status: async () => stripe,
  balance: async () => [],
  recent: async () => [],
  setInterval: async (id, interval) => void intervals.push([id, interval]),
  readNotification(body, signature) {
    if (signature !== 'gut') throw new Error('falsch');
    return JSON.parse(body.toString()).id;
  },
};
beforeAll(async () => {
  h = await createHarness({ payouts: () => payouts });
});
afterAll(() => h?.close());

let count = 0;
const CHF = (amount_minor: number, billing_interval = 'month') => ({
  currency: 'CHF',
  model: 'fixed',
  amount_minor,
  billing_interval,
});
const text = (value: string) => [{ kind: 'paragraph', content: { text: value } }];

/** Creator nach dem Onboarding, mit einer unfertigen Stufe zu CHF 5. */
async function creator({ minor = false, types = ['music'] } = {}) {
  const handle = `bereich${++count}`;
  const birth_date = minor ? `${new Date().getUTCFullYear() - 17}-01-01` : '1996-03-14';
  const client = await h.signIn(`${handle}@example.com`);
  const step = async (n: number, body: object) =>
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  await step(1, { name: 'Mira Vale', handle, birth_date });
  if (minor) {
    const guardian = { guardian_name: 'Ada Vale', guardian_email: 'ada@example.com' };
    await client.request('POST', '/v1/creators/me/guardian-consent', guardian);
  }
  await step(2, { creator_types: types });
  await step(3, { features: [{ key: 'tips', enabled: true }] });
  await step(4, { accent_color: '#3b5bdb' });
  await step(5, {
    kind: 'tier',
    tier_name: 'Backstage',
    monthly_price: { amount_minor: 500, currency: 'CHF' },
  });
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  const get = async (path: string) => (await client.request('GET', `/v1${path}`)).json();
  return { ...client, id, handle, get, send: client.request };
}
type Creator = Awaited<ReturnType<typeof creator>>;

async function secondFactor(c: Creator) {
  await h.db.passkeys.create({
    data: {
      user_id: c.user.id,
      credential_id: Buffer.from(randomUUID()),
      public_key: Buffer.from('x'),
    },
  });
  await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: new Date() } });
}
async function post(c: Creator, data: object = {}) {
  const made = await c.send('POST', '/v1/posts', {
    type: 'text',
    title: 'Erster Beitrag',
    blocks: text('Hallo zusammen'),
    ...data,
  });
  expect(made.statusCode).toBe(201);
  const live = await c.send('POST', `/v1/posts/${made.json().id}/publish`, {});
  expect(live.statusCode).toBe(200);
  return live.json();
}
async function online() {
  const c = await creator();
  await secondFactor(c);
  const [tier] = (await c.get('/tiers')).items;
  const done = await c.send('PATCH', `/v1/tiers/${tier.id}`, { benefits: ['Demos'], status: 'published' });
  expect(done.statusCode).toBe(200);
  await post(c);
  expect((await c.send('POST', '/v1/creators/me/publish')).statusCode).toBe(200);
  return { ...c, tier };
}
const paid = (c: Creator) =>
  h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      stripe_account_id: `acct_${randomUUID()}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
async function image(c: Creator, purpose = 'content') {
  const media = await h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'image',
      purpose,
      status: 'ready',
      file_name: 'a.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1,
      width: 800,
      height: 600,
    },
  });
  for (const kind of ['thumbnail', 'display', 'blur_medium']) {
    const storage_key = `images/${media.id}/${kind}.webp`;
    h.files.set(storage_key, Buffer.from(kind));
    await h.db.media_variants.create({
      data: { media_id: media.id, kind, storage_key, mime_type: 'image/webp' },
    });
  }
  return media.id;
}

describe('Checkliste und Veröffentlichen', () => {
  it('nennt, was fehlt, und veröffentlicht erst danach', async () => {
    const c = await creator();
    const state = await c.get('/creators/me/publish-state');
    expect(state).toMatchObject({ status: 'draft', can_publish: false, paid_offers_visible: false });
    expect(state.checklist.map((i: { key: string }) => i.key)).toEqual([
      'second_factor',
      'first_post',
      'tiers_ready',
      'payout_account',
      'publish_page',
    ]);
    expect(code(await c.send('POST', '/v1/creators/me/publish'))).toEqual([403, 'mfa_required']);

    await secondFactor(c);
    const denied = await c.send('POST', '/v1/creators/me/publish');
    expect(code(denied)).toEqual([409, 'publish_incomplete']);
    expect(denied.json().errors.map((e: { field: string }) => e.field)).toEqual([
      'first_post',
      'tiers_ready',
    ]);

    await post(c);
    const [tier] = (await c.get('/tiers')).items;
    expect(code(await c.send('PATCH', `/v1/tiers/${tier.id}`, { status: 'published' }))).toEqual([
      422,
      'invalid_input',
    ]);
    await c.send('PATCH', `/v1/tiers/${tier.id}`, { status: 'published', benefits: ['Demos'] });
    expect(await c.get('/creators/me/publish-state')).toMatchObject({ can_publish: true });

    expect((await c.send('POST', '/v1/creators/me/publish')).json()).toMatchObject({ status: 'published' });
    expect((await h.browser().request('GET', `/v1/creators/${c.handle}`)).statusCode).toBe(200);
    expect((await c.send('POST', '/v1/creators/me/unpublish')).json()).toMatchObject({ status: 'draft' });
    expect((await h.browser().request('GET', `/v1/creators/${c.handle}`)).statusCode).toBe(404);
  });

  it('verlangt unter 18 die Zustimmung, auch vor der Auszahlung', async () => {
    const c = await creator({ minor: true });
    const { checklist } = await c.get('/creators/me/publish-state');
    expect(checklist[0]).toMatchObject({ key: 'guardian_consent', done: false, required: true });
    await secondFactor(c);
    const body = { country: 'CH', payout_currency: 'CHF' };
    expect(code(await c.send('POST', '/v1/payout-account', body))).toEqual([
      409,
      'guardian_consent_required',
    ]);
  });

  it('zählt im Profil aktuelle Mitglieder einmal und nur öffentlich gelistete Posts', async () => {
    const c = await online();
    const visitor = h.browser();
    const profile = async () => (await visitor.request('GET', `/v1/creators/${c.handle}`)).json();
    expect(await profile()).toMatchObject({ member_count: 0, post_count: 1 });
    const grant = { creator_id: c.id, resource_type: 'tier', resource_id: c.tier.id, source_type: 'manual' };
    const person = async () =>
      (await h.db.users.create({ data: { email: randomUUID() + '@example.test' } })).id;
    const user_id = await person();
    const now = Date.now();
    await h.db.entitlements.createMany({
      data: [
        { ...grant, user_id },
        { ...grant, user_id, source_type: 'gift', source_id: randomUUID() },
        { ...grant, user_id: await person(), starts_at: new Date(now + 60000) },
        {
          ...grant,
          user_id: await person(),
          starts_at: new Date(now - 60000),
          ends_at: new Date(now - 1000),
        },
        { ...grant, user_id: await person(), revoked_at: new Date(), revoke_reason: 'manual' },
      ],
    });
    const entry = {
      creator_id: c.id,
      type: 'text',
      title: 'Beispiel',
      status: 'published',
      published_at: new Date(),
    };
    await h.db.posts.createMany({
      data: [
        { ...entry, slug: 'vorschau' },
        { ...entry, slug: 'verborgen', locked_visibility: 'hidden' },
        { ...entry, slug: 'entwurf', status: 'draft', published_at: null },
        { ...entry, slug: 'entfernt', deleted_at: new Date() },
      ],
    });
    expect(await profile()).toMatchObject({ member_count: 1, post_count: 1 });
    await paid(c);
    expect(await profile()).toMatchObject({ member_count: 1, post_count: 2 });
    await h.db.creator_features.updateMany({
      where: { creator_id: c.id, feature: 'posts' },
      data: { enabled: false },
    });
    expect(await profile()).toMatchObject({ member_count: 1, post_count: 0 });
  });

  it('hält den Wunsch nach E-Mails fest und meldet auch ohne Anmeldung ab', async () => {
    const c = await online();
    const fan = await h.signIn(`brief-${c.handle}@example.com`);
    const wants = async () =>
      (await fan.request('GET', `/v1/creators/${c.handle}`)).json().creator.email_opt_in;
    const follow = (email_opt_in: boolean) =>
      fan.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in });
    expect(await wants()).toBe(false);
    await follow(true);
    expect(await wants()).toBe(true);

    const { user_id } = await h.db.follows.findFirstOrThrow({ where: { creator_id: c.id } });
    const token = randomUUID();
    await h.db.email_messages.create({
      data: {
        creator_id: c.id,
        user_id,
        to_email: 'fan@example.com',
        kind: 'new_post',
        unsubscribe_token_hash: hashToken(token),
      },
    });
    const visitor = h.browser();
    const leave = (value: string) => visitor.request('POST', '/v1/email-unsubscribe', { token: value });
    expect(code(await leave('falsch'))).toEqual([422, 'link_invalid']);
    expect(await wants()).toBe(true);
    expect((await leave(token)).statusCode).toBe(204);
    expect((await leave(token)).statusCode).toBe(204);
    expect(await wants()).toBe(false);
    expect((await fan.request('GET', `/v1/creators/${c.handle}`)).json().creator.following).toBe(true);

    // Der Knopf im Mailprogramm: Formular, fremde Herkunft, kein Cookie. Nur öffnen meldet nicht ab.
    await follow(true);
    const url = `/v1/email-unsubscribe/one-click?token=${token}`;
    const opened = await h.app.inject({ method: 'GET', url });
    expect([opened.statusCode, opened.headers.location]).toEqual([
      302,
      expect.stringMatching(new RegExp(`/abmelden#${token}$`)),
    ]);
    expect(await wants()).toBe(true);
    const clicked = await h.app.inject({
      method: 'POST',
      url,
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://mail.example' },
      payload: 'List-Unsubscribe=One-Click',
    });
    expect(clicked.statusCode).toBe(204);
    expect(await wants()).toBe(false);
  });

  it('speichert formatierten Text und findet ihn weiter in der Suche', async () => {
    const c = await online();
    const bold = { type: 'bold', from: 2, to: 7 };
    const send = (content: object, kind = 'paragraph') =>
      c.send('POST', '/v1/posts', { type: 'text', title: 'Brief', blocks: [{ kind, content }] });
    const saved = await send({ text: '  Hallo Bern', styles: [bold] });
    expect(saved.json().blocks).toMatchObject([
      { content: { text: 'Hallo Bern', styles: [{ type: 'bold', from: 0, to: 5 }] } },
    ]);
    await c.send('POST', `/v1/posts/${saved.json().id}/publish`, {});
    const found = await h.browser().request('GET', `/v1/creators/${c.handle}/posts?query=bern`);
    expect(found.json().items).toHaveLength(1);
    expect((await send({ text: 'Lied\nZugabe', ordered: false }, 'list')).statusCode).toBe(201);
    const link = { type: 'link', from: 0, to: 2, href: 'javascript:alert(1)' };
    expect(code(await send({ text: 'Hallo', styles: [link] }))).toEqual([422, 'invalid_input']);
    expect(code(await send({ text: 'Hallo', html: '<b>' }))).toEqual([422, 'invalid_input']);
  });

  it('nimmt den Versand per E-Mail nur an, bis der Beitrag erscheint', async () => {
    const c = await online();
    const draft = (
      await c.send('POST', '/v1/posts', {
        type: 'text',
        title: 'Brief',
        blocks: [{ kind: 'paragraph', content: { text: 'Hallo' } }],
        send_as_email: true,
      })
    ).json();
    expect(draft.send_as_email).toBe(true);
    const live = await c.send('POST', `/v1/posts/${draft.id}/publish`, {});
    expect(live.json()).toMatchObject({ status: 'published', send_as_email: true });
    expect((await c.send('PATCH', `/v1/posts/${draft.id}`, { title: 'Neu' })).statusCode).toBe(200);
    const late = await c.send('PATCH', `/v1/posts/${draft.id}`, { send_as_email: false });
    expect(late.json().errors).toMatchObject([{ field: 'send_as_email', code: 'too_late' }]);
  });

  it('lässt eine gesperrte Seite nicht wieder online gehen', async () => {
    const c = await online();
    await h.db.creators.update({ where: { id: c.id }, data: { status: 'suspended' } });
    expect(code(await c.send('POST', '/v1/creators/me/unpublish'))).toEqual([403, 'creator_suspended']);
    expect(code(await c.send('POST', '/v1/creators/me/publish'))).toEqual([403, 'creator_suspended']);
  });

  it('ist ohne Creator-Seite und vor dem Onboarding zu', async () => {
    const fan = await h.signIn('nur-fan@example.com');
    for (const path of [
      '/creators/me',
      '/creators/me/publish-state',
      '/tiers',
      '/posts',
      '/products',
      '/studio/home',
    ]) {
      expect(code(await fan.request('GET', `/v1${path}`))).toEqual([403, 'creator_required']);
    }
    await fan.request('PUT', '/v1/onboarding/steps/1', {
      name: 'A',
      handle: 'halbfertig',
      birth_date: '1990-01-01',
    });
    const early = await fan.request('POST', '/v1/posts', { type: 'text', title: 'x' });
    expect(code(early)).toEqual([409, 'onboarding_incomplete']);
  });
});

describe('Seite bearbeiten', () => {
  it('speichert Profil, Farbe und Abschnitte', async () => {
    const c = await creator();
    const avatar_media_id = await image(c, 'public_image');
    expect(
      (await c.send('PATCH', '/v1/creators/me', { bio: ' Musik ', avatar_media_id })).json(),
    ).toMatchObject({
      bio: 'Musik',
      avatar: { media_id: avatar_media_id },
      url: `https://${c.handle}.aera.example`,
      plan: 'standard',
    });
    expect(
      (await c.send('PATCH', '/v1/creators/me/theme', { accent_color: '#AA0033' })).json(),
    ).toMatchObject({
      accent_color: '#aa0033',
    });
    const discount = { percent: 20, months: 3 };
    const profile = (retention_discount: object | null) =>
      c.send('PATCH', '/v1/creators/me', { retention_discount });
    expect((await profile(discount)).json().retention_discount).toEqual(discount);
    expect(code(await profile({ percent: 60, months: 3 }))).toEqual([422, 'invalid_input']);
    expect((await profile(null)).json().retention_discount).toBeNull();
    expect(await c.get('/creators/me/theme')).toMatchObject({ accent_color: '#aa0033', layout: 'split' });
    expect((await c.send('PATCH', '/v1/creators/me/theme', { layout: 'banner' })).json()).toMatchObject({
      accent_color: '#aa0033',
      layout: 'banner',
    });
    expect((await c.send('PATCH', '/v1/creators/me/theme', { layout: 'x' })).statusCode).toBe(422);

    const page = await c.get('/pages/home');
    expect(page.sections.map((s: { kind: string }) => s.kind)).toEqual([
      'header',
      'about',
      'offers',
      'shop',
      'posts',
    ]);
    const [header, about, offers, shop, posts] = page.sections;
    const input = ({ id, kind, is_visible, content }: typeof about) => ({ id, kind, is_visible, content });
    const saved = await c.send('PATCH', '/v1/pages/home', {
      updated_at: page.updated_at,
      sections: [
        input(header),
        input(posts),
        { ...input(about), content: { title: 'Über mich', text: 'Hallo' } },
        { kind: 'faq', is_visible: true, content: { items: [{ question: 'Wann?', answer: 'Bald' }] } },
      ],
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().sections.map((s: { kind: string }) => s.kind)).toEqual([
      'header',
      'posts',
      'about',
      'faq',
    ]);
    expect(saved.json().sections[2].id).toBe(about.id);

    const patch = (body: object) => c.send('PATCH', '/v1/pages/home', body);
    // Ein zweites offenes Fenster überschreibt nichts.
    expect(code(await patch({ updated_at: page.updated_at, sections: [input(header)] }))).toEqual([
      409,
      'page_changed',
    ]);
    expect(code(await patch({ sections: [input(posts), input(header)] }))).toEqual([422, 'invalid_input']);
    expect(code(await patch({ sections: [input(header), input(offers), input(offers)] }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await patch({ sections: [input(header), input(shop), input(shop)] }))).toEqual([
      422,
      'invalid_input',
    ]);
    const wrong = { ...input(about), content: { html: '<b>' } };
    expect(code(await patch({ sections: [input(header), wrong] }))).toEqual([422, 'invalid_input']);
  });

  it('legt den Shop beim ersten Produkt auch ohne Angebotsabschnitt genau einmal an', async () => {
    const c = await creator({ types: ['writing'] });
    const header = { kind: 'header', is_visible: true, content: {} };
    await c.send('PATCH', '/v1/pages/home', { sections: [header] });
    const product = { kind: 'file', name: 'Anleitung' };
    expect((await c.send('POST', '/v1/products', product)).statusCode).toBe(201);
    const shop = { kind: 'shop', is_visible: false, content: { title: 'Meine Anleitungen' } };
    const saved = await c.send('PATCH', '/v1/pages/home', { sections: [header, shop] });
    expect(saved.statusCode).toBe(200);
    await c.send('POST', '/v1/products', product);
    await c.send('PATCH', '/v1/creators/me/features/shop', { enabled: true });
    expect((await c.get('/pages/home')).sections).toMatchObject([header, shop]);
  });

  it('schaltet Bereiche ein und aus, ohne Inhalte zu löschen', async () => {
    const c = await creator({ types: ['writing'] });
    const set = (key: string, enabled: boolean) =>
      c.send('PATCH', `/v1/creators/me/features/${key}`, { enabled });
    expect((await set('memberships', false)).json()).toEqual({
      key: 'memberships',
      enabled: false,
      available: true,
    });
    expect((await c.get('/tiers')).items).toHaveLength(1);
    const { checklist } = await c.get('/creators/me/publish-state');
    expect(checklist.map((i: { key: string }) => i.key)).not.toContain('tiers_ready');
    expect((await set('courses', true)).statusCode).toBeLessThan(300);

    const page = await c.get('/pages/home');
    await c.send('PATCH', '/v1/pages/home', { sections: [{ ...page.sections[0], position: undefined }] });
    await set('memberships', true);
    expect((await c.get('/pages/home')).sections.map((s: { kind: string }) => s.kind)).toEqual([
      'header',
      'offers',
    ]);
    expect((await c.get('/creators/me/features')).items).toContainEqual({
      key: 'memberships',
      enabled: true,
      available: true,
    });
  });
});

describe('Stufen und Produkte', () => {
  it('ändert Preise nur durch neue Preise', async () => {
    const c = await creator();
    const [tier] = (await c.get('/tiers')).items;
    const changed = await c.send('PATCH', `/v1/tiers/${tier.id}`, { prices: [CHF(700), CHF(7000, 'year')] });
    expect(changed.json().prices.map((p: { amount_minor: number }) => p.amount_minor)).toEqual([700, 7000]);
    const rows = await h.db.prices.findMany({ where: { tier_id: tier.id }, orderBy: { valid_from: 'asc' } });
    expect(rows.map((p) => [Number(p.amount_minor), p.valid_until !== null])).toEqual(
      expect.arrayContaining([
        [500, true],
        [700, false],
        [7000, false],
      ]),
    );
    expect(await h.db.sales_settings_log.count({ where: { target_id: tier.id } })).toBe(2);
    const twice = await c.send('PATCH', `/v1/tiers/${tier.id}`, { prices: [CHF(700), CHF(800)] });
    expect(code(twice)).toEqual([422, 'invalid_input']);

    const made = await c.send('POST', '/v1/tiers', {
      name: 'Neu',
      prices: [CHF(900)],
      benefits: ['A'],
      status: 'published',
    });
    expect(made.json()).toMatchObject({ rank: 2, status: 'published', seats_left: null });
    expect((await c.send('DELETE', `/v1/tiers/${made.json().id}`)).statusCode).toBe(204);
    expect((await c.get('/tiers')).items).toHaveLength(1);
    expect(code(await c.send('PATCH', `/v1/tiers/${made.json().id}`, { name: 'x' }))).toEqual([
      409,
      'tier_archived',
    ]);
  });

  it('legt Produkte als Entwurf an', async () => {
    const c = await creator({ types: ['art'] });
    const body = { kind: 'file', name: 'Grüsse', prices: [CHF(1200, 'once')] };
    const a = (await c.send('POST', '/v1/products', body)).json();
    const b = (await c.send('POST', '/v1/products', body)).json();
    expect([a.slug, b.slug, a.status]).toEqual(['gruesse', 'gruesse-2', 'draft']);
    expect(
      (await c.send('PATCH', `/v1/products/${a.id}`, { description: 'Vier Bilder' })).json(),
    ).toMatchObject({
      description: 'Vier Bilder',
      prices: [{ amount_minor: 1200 }],
    });
    expect((await c.send('DELETE', `/v1/products/${b.id}`)).statusCode).toBe(204);
    expect((await c.get('/products')).items).toHaveLength(1);
  });

  it('erzeugt den Profilbildausschnitt aus dem eigenen Bild und lässt die volle Ansicht unverändert', async () => {
    const c = await online();
    const save = (body: object) => c.send('PATCH', '/v1/creators/me', body);
    const avatar_media_id = await image(c, 'public_image');
    const original = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#ff0000' } })
      .composite([
        {
          input: { create: { width: 100, height: 100, channels: 3, background: '#0000ff' } },
          left: 300,
          top: 100,
        },
      ])
      .webp()
      .toBuffer();
    const key = `images/${avatar_media_id}/display.webp`;
    h.files.set(key, original);
    const avatar_crop = { x: 100, y: 100, zoom: 200 };
    const body = { avatar_media_id, avatar_crop };
    expect((await save({ avatar_crop })).statusCode).toBe(422);
    expect((await save({ ...body, avatar_crop: { ...avatar_crop, zoom: 401 } })).statusCode).toBe(422);
    expect((await (await creator()).send('PATCH', '/v1/creators/me', body)).statusCode).toBe(422);
    expect((await c.send('PATCH', '/v1/me', body)).statusCode).toBe(422);
    const { avatar } = (await save(body)).json();
    expect(avatar).toMatchObject({ media_id: avatar_media_id, crop: avatar_crop, width: 100, height: 100 });
    expect((await c.get('/creators/' + c.handle)).creator.avatar).toEqual(avatar);
    const url = new URL(avatar.url);
    const response = await h.browser().request('GET', url.pathname + url.search);
    expect(response.statusCode).toBe(200);
    const { channels } = await sharp(response.rawPayload).stats();
    expect(channels[2]!.mean).toBeGreaterThan(240);
    const second = (await save({ ...body, avatar_crop: { x: 0, y: 0, zoom: 100 } })).json().avatar;
    expect(second.url).not.toEqual(avatar.url);
    expect(second.width).toBe(200);
    expect(h.files.get(key)).toEqual(original);
    expect([...h.files.keys()].filter((k) => k.startsWith(`images/${avatar_media_id}/avatar-`))).toHaveLength(
      1,
    );
  });

  it('zeigt den Titelbildausschnitt öffentlich und setzt ihn für ein neues Bild zurück', async () => {
    const c = await online();
    const save = (body: object) => c.send('PATCH', '/v1/creators/me', body);
    const cover_media_id = await image(c, 'public_image');
    const cover_crop = { x: 25.5, y: 85, zoom: 175 };
    expect((await save({ cover_media_id, cover_crop })).json().cover.crop).toEqual(cover_crop);
    await save({ bio: 'Heute im Atelier' });
    expect((await c.get('/creators/me')).cover.crop).toEqual(cover_crop);
    expect((await c.get('/creators/' + c.handle)).creator.cover.crop).toEqual(cover_crop);
    for (const change of [{ x: -1 }, { y: 101 }, { zoom: 99 }, { zoom: 401 }, { zoom: 100.5 }]) {
      expect((await save({ cover_media_id, cover_crop: { ...cover_crop, ...change } })).statusCode).toBe(422);
    }
    expect((await save({ cover_crop })).statusCode).toBe(422);
    expect((await save({ cover_media_id: null, cover_crop })).statusCode).toBe(422);
    const replaced = await save({ cover_media_id: await image(c, 'public_image') });
    expect(replaced.json().cover.crop).toEqual({ x: 50, y: 50, zoom: 100 });
    expect((await save({ cover_media_id: null })).json().cover).toBeNull();
  });

  it('speichert den Probezeithinweis und den Bildausschnitt je Stufe und zeigt sie öffentlich', async () => {
    const c = await online();
    await paid(c);
    const image_media_id = await image(c, 'public_image');
    const crop = { x: 12.5, y: 90, zoom: 160 };
    const created = await c.send('POST', '/v1/tiers', {
      name: 'Atelier',
      trial_days: 7,
      trial_text: '  Schau eine Woche rein!  ',
      image_media_id,
      image_crop: crop,
      image_placement: 'background',
    });
    expect(created.statusCode).toBe(201);
    const card = {
      trial_text: 'Schau eine Woche rein!',
      image_placement: 'background',
      image: { media_id: image_media_id, crop },
    };
    expect(created.json()).toMatchObject(card);
    const save = (body: object) => c.send('PATCH', '/v1/tiers/' + c.tier.id, body);
    expect((await save({ image_media_id })).json().image.crop).toEqual({ x: 50, y: 50, zoom: 100 });
    await save({
      image_media_id,
      image_crop: crop,
      image_placement: 'background',
      trial_days: 7,
      trial_text: card.trial_text,
    });
    await save({ name: 'Live' });
    expect((await c.get('/creators/' + c.handle)).tiers[0]).toMatchObject(card);
    for (const change of [
      { image_media_id: await image(await creator(), 'public_image') },
      { image_media_id: await image(c) },
      { image_placement: 'side' },
      { image_crop: crop },
      { image_media_id, image_crop: { ...crop, zoom: 401 } },
      { trial_text: 'a'.repeat(181) },
    ])
      expect((await save(change)).statusCode).toBe(422);
    const changed = await save({
      image_media_id: await image(c, 'public_image'),
      image_placement: 'top',
      trial_text: '  ',
    });
    expect(changed.json()).toMatchObject({
      image: { crop: { x: 50, y: 50, zoom: 100 } },
      image_placement: 'top',
      trial_text: null,
    });
    await save({ image_media_id: null });
    expect((await c.get('/creators/' + c.handle)).tiers[0]).toMatchObject({
      trial_days: 7,
      trial_text: null,
      image: null,
    });
  });

  it('trennt Creator voneinander', async () => {
    const [a, b] = [await creator(), await creator()];
    const [tier] = (await a.get('/tiers')).items;
    const p = await post(a);
    const product = (await a.send('POST', '/v1/products', { kind: 'file', name: 'x' })).json();
    const foreign = await image(a);
    for (const [method, path, body] of [
      ['PATCH', `/tiers/${tier.id}`, { name: 'x' }],
      ['DELETE', `/tiers/${tier.id}`],
      ['PATCH', `/products/${product.id}`, { name: 'x' }],
      ['DELETE', `/products/${product.id}`],
      ['GET', `/posts/${p.id}/draft`],
      ['PATCH', `/posts/${p.id}`, { title: 'x' }],
      ['DELETE', `/posts/${p.id}`],
      ['POST', `/posts/${p.id}/publish`, {}],
      ['POST', `/posts/${p.id}/restore`],
      ['POST', `/posts/${p.id}/unschedule`],
      ['POST', `/posts/${p.id}/archive`],
      ['PUT', `/posts/${p.id}/pin`],
      ['DELETE', `/posts/${p.id}/pin`],
      ['GET', `/creators/${a.handle}?preview_as=visitor`],
      ['GET', `/images/${foreign}/display`],
    ] as const) {
      expect((await b.send(method, `/v1${path}`, body)).statusCode, `${method} ${path}`).toBe(404);
    }
    const base = { type: 'image', title: 'x' };
    for (const body of [
      { ...base, media: [{ media_id: foreign, is_locked: true }] },
      { ...base, access: [{ kind: 'tier', tier_id: tier.id }] },
    ]) {
      expect(code(await b.send('POST', '/v1/posts', body))).toEqual([422, 'invalid_input']);
    }
    expect(code(await b.send('PATCH', '/v1/creators/me', { cover_media_id: foreign }))).toEqual([
      422,
      'invalid_input',
    ]);
  });
});

describe('Beiträge', () => {
  it('führt vom Entwurf bis zum Wiederherstellen', async () => {
    const c = await creator();
    const draft = (await c.send('POST', '/v1/posts', { type: 'text', title: '' })).json();
    expect(draft).toMatchObject({ status: 'draft', slug: 'beitrag', access: [{ kind: 'public' }] });
    const publish = () => c.send('POST', `/v1/posts/${draft.id}/publish`, {});
    expect(code(await publish())).toEqual([422, 'invalid_input']);
    const edit = (body: object) => c.send('PATCH', `/v1/posts/${draft.id}`, body);
    expect((await edit({ title: 'Neue Single', blocks: text('Ab Freitag') })).json()).toMatchObject({
      slug: 'neue-single',
    });
    expect((await publish()).json()).toMatchObject({ status: 'published' });
    // Nach dem Erscheinen bleibt die Adresse, und leer werden darf der Beitrag nicht.
    expect((await edit({ title: 'Andere Single' })).json()).toMatchObject({ slug: 'neue-single' });
    expect(code(await edit({ blocks: [] }))).toEqual([422, 'invalid_input']);

    expect((await c.send('DELETE', `/v1/posts/${draft.id}`)).statusCode).toBe(204);
    expect((await c.get('/posts')).items).toEqual([]);
    expect((await c.send('POST', `/v1/posts/${draft.id}/restore`)).json()).toMatchObject({ id: draft.id });
    expect((await c.get(`/posts?status=published`)).items).toHaveLength(1);

    await h.db.entitlements.create({
      data: {
        user_id: c.user.id,
        creator_id: c.id,
        resource_type: 'post',
        resource_id: draft.id,
        source_type: 'manual',
      },
    });
    expect(code(await c.send('DELETE', `/v1/posts/${draft.id}`))).toEqual([409, 'already_sold']);
  });

  it('plant, verschiebt und bricht einen Plan ab', async () => {
    const c = await online();
    const { id } = (await c.send('POST', '/v1/posts', { type: 'text', title: 'Bald' })).json();
    const plan = (publish_at: string | null) => c.send('POST', `/v1/posts/${id}/publish`, { publish_at });
    const hours = (n: number) => new Date(Date.now() + n * 3600 * 1000).toISOString();
    expect(code(await plan(hours(2)))).toEqual([422, 'invalid_input']);
    await c.send('PATCH', `/v1/posts/${id}`, { blocks: text('Hallo') });
    for (const wrong of [hours(-1), hours(24 * 400)]) {
      expect((await plan(wrong)).json().errors[0].field).toBe('publish_at');
    }
    const at = hours(2);
    expect((await plan(at)).json()).toMatchObject({
      status: 'scheduled',
      publish_at: at,
      published_at: null,
    });
    // Was geplant ist, darf nicht wieder unvollständig werden.
    expect(code(await c.send('PATCH', `/v1/posts/${id}`, { title: '' }))).toEqual([422, 'invalid_input']);
    const later = hours(30);
    expect((await plan(later)).json()).toMatchObject({ publish_at: later });
    expect((await c.get(`/posts?from=${hours(29)}&to=${hours(31)}`)).items).toMatchObject([{ id }]);
    expect((await c.get(`/posts?from=${hours(1)}&to=${hours(3)}`)).items).toEqual([]);
    expect((await c.get('/posts?status=scheduled')).items).toMatchObject([{ id }]);
    const seen = (await h.browser().request('GET', `/v1/creators/${c.handle}/posts`)).json().items;
    expect(seen).toMatchObject([{ title: 'Erster Beitrag' }]);

    const stop = () => c.send('POST', `/v1/posts/${id}/unschedule`);
    expect((await stop()).json()).toMatchObject({ status: 'draft', publish_at: null });
    expect(code(await stop())).toEqual([409, 'post_not_scheduled']);
    await plan(later);
    expect((await plan(null)).json()).toMatchObject({ status: 'published', publish_at: null });
    expect(code(await plan(later))).toEqual([409, 'post_not_draft']);
  });

  it('archiviert, holt zurück, pinnt an und sucht', async () => {
    const c = await online();
    const [first] = (await c.get('/posts')).items;
    const second = await post(c, { title: '100% Applaus' });
    const act = (method: 'POST' | 'PUT' | 'DELETE', id: string, name: string, body?: object) =>
      c.send(method, `/v1/posts/${id}/${name}`, body);
    const visible = async (query = '') =>
      (await h.browser().request('GET', `/v1/creators/${c.handle}/posts${query}`))
        .json()
        .items.map((i: { title: string; pinned: boolean }) => [i.title, i.pinned]);

    expect((await act('PUT', first.id, 'pin')).statusCode).toBe(204);
    expect(await visible()).toEqual([
      ['Erster Beitrag', true],
      ['100% Applaus', false],
    ]);
    await act('PUT', second.id, 'pin');
    expect(await visible()).toEqual([
      ['100% Applaus', true],
      ['Erster Beitrag', false],
    ]);
    expect((await act('DELETE', second.id, 'pin')).statusCode).toBe(204);
    await act('PUT', first.id, 'pin');

    const archived = (await act('POST', first.id, 'archive')).json();
    expect(archived).toMatchObject({ status: 'archived', pinned: false });
    expect(await visible()).toEqual([['100% Applaus', false]]);
    expect((await c.get('/posts')).items).toHaveLength(1);
    expect((await c.get('/posts?status=archived')).items).toMatchObject([{ id: first.id }]);
    expect(code(await act('PUT', first.id, 'pin'))).toEqual([409, 'post_not_published']);
    expect((await act('POST', first.id, 'publish', {})).json()).toMatchObject({
      status: 'published',
      published_at: first.published_at,
    });
    const draft = (await c.send('POST', '/v1/posts', { type: 'text', title: 'Entwurf' })).json();
    expect(code(await act('POST', draft.id, 'archive'))).toEqual([409, 'post_not_published']);

    const find = async (query: string) => (await c.get(`/posts?query=${encodeURIComponent(query)}`)).items;
    expect(await find('applaus')).toHaveLength(1);
    expect(await find('0%')).toHaveLength(1);
    expect(await find('_')).toHaveLength(0);
  });

  it('zeigt jeder Rolle nur, was sie sehen darf', async () => {
    const c = await online();
    const media_id = await image(c);
    const secret = 'Geheimer Text nur für Mitglieder';
    const locked = await post(c, {
      type: 'image',
      title: 'Hinter den Kulissen',
      blocks: text(secret),
      media: [{ media_id, is_locked: true }],
      access: [{ kind: 'tier', tier_id: c.tier.id }],
    });
    await post(c, { title: 'Für Follower', access: [{ kind: 'follower' }] });

    const list = async (client: Pick<Creator, 'request'>, query = '') =>
      (await client.request('GET', `/v1/creators/${c.handle}/posts${query}`)).json().items;
    const seen = (items: { title: string; access_reason: string | null }[]) =>
      items.map((i) => [i.title, i.access_reason]);
    const visitor = h.browser();
    const fan = await h.signIn(`fan-${c.handle}@example.com`);

    // Solange die Auszahlung fehlt, bleiben bezahlte Angebote ganz verborgen.
    expect(seen(await list(visitor))).toEqual([
      ['Für Follower', null],
      ['Erster Beitrag', 'public'],
    ]);
    expect((await visitor.request('GET', `/v1/creators/${c.handle}`)).json()).toMatchObject({
      tiers: [],
      tips_enabled: false,
    });
    await paid(c);
    expect((await visitor.request('GET', `/v1/creators/${c.handle}`)).json()).toMatchObject({
      tiers: [{ name: 'Backstage' }],
      tips_enabled: true,
      show_platform_badge: true,
      creator: { following: false, membership_tier_id: null },
    });

    const response = await visitor.request('GET', `/v1/creators/${c.handle}/posts?slug=${locked.slug}`);
    expect(response.body).not.toContain('Geheimer');
    expect(response.json().items[0]).toMatchObject({
      has_access: false,
      blocks: [],
      media: [],
      locked: {
        blurred_images: [{ media_id }],
        placeholder_line_lengths: [secret.length],
        cheapest_offer: { kind: 'tier', price: { amount_minor: 500 }, action_label: 'Mitglied werden' },
      },
    });

    const picture = async (client: Pick<Creator, 'request'>, variant: string) =>
      (await client.request('GET', `/v1/images/${media_id}/${variant}`)).statusCode;
    expect([await picture(visitor, 'display'), await picture(visitor, 'blur')]).toEqual([404, 200]);
    expect([await picture(fan, 'thumbnail'), await picture(c, 'display')]).toEqual([404, 200]);

    const follow = `/v1/creators/${c.handle}/follow`;
    expect(code(await visitor.request('POST', follow, { email_opt_in: false }))).toEqual([
      401,
      'unauthorized',
    ]);
    expect(code(await c.send('POST', follow, { email_opt_in: false }))).toEqual([409, 'own_page']);
    expect((await fan.request('POST', follow, { email_opt_in: true })).statusCode).toBe(204);
    expect(seen(await list(fan))).toContainEqual(['Für Follower', 'follower']);
    expect((await c.get('/studio/home')).new_followers_month).toBe(1);
    expect((await fan.request('DELETE', follow)).statusCode).toBe(204);
    expect(seen(await list(fan))).toContainEqual(['Für Follower', null]);

    await h.db.entitlements.create({
      data: {
        user_id: fan.user.id,
        creator_id: c.id,
        resource_type: 'tier',
        resource_id: c.tier.id,
        source_type: 'manual',
      },
    });
    expect(seen(await list(fan))).toContainEqual(['Hinter den Kulissen', 'tier']);
    expect(await picture(fan, 'display')).toBe(200);

    // «Als Fan ansehen» zeigt dasselbe, ohne dass es diese Fans gibt.
    const as = async (query: string) => seen(await list(c, `?preview_as=${query}`));
    expect(await as('visitor')).toContainEqual(['Für Follower', null]);
    expect(await as('follower')).toEqual([
      ['Für Follower', 'follower'],
      ['Hinter den Kulissen', null],
      ['Erster Beitrag', 'public'],
    ]);
    expect(await as(`tier&tier_id=${c.tier.id}`)).toContainEqual(['Hinter den Kulissen', 'tier']);
    expect((await fan.request('GET', `/v1/creators/${c.handle}/posts?preview_as=follower`)).statusCode).toBe(
      404,
    );
  });

  it('verkauft einzeln und zeigt nur, was über der Paywall steht', async () => {
    const c = await online();
    await paid(c);
    const [free, shut] = [await image(c), await image(c)];
    const single = { ...CHF(400, 'once'), model: 'pay_what_you_want', suggested_minor: 900 };
    const body = {
      type: 'image',
      title: 'Demo',
      blocks: [
        ...text('Offener Anriss'),
        { kind: 'paywall_start', content: {} },
        ...text('Geheime Mitte'),
        { kind: 'paywall_end', content: {} },
        ...text('Offener Schluss'),
      ],
      media: [
        { media_id: free, is_locked: false },
        { media_id: shut, is_locked: true },
      ],
      access: [{ kind: 'tier', tier_id: c.tier.id }, { kind: 'purchase' }],
      lock_message: 'Mit allen Skizzen',
    };
    // Ohne Preis bleibt es ein Entwurf.
    const draft = (await c.send('POST', '/v1/posts', body)).json();
    const publish = `/v1/posts/${draft.id}/publish`;
    expect((await c.send('POST', publish, {})).json().errors).toMatchObject([
      { field: 'prices', code: 'missing' },
    ]);
    const low = { prices: [{ ...single, suggested_minor: 300 }] };
    expect((await c.send('PATCH', `/v1/posts/${draft.id}`, low)).statusCode).toBe(422);
    const patch = async (data: object) => {
      const response = await c.send('PATCH', `/v1/posts/${draft.id}`, data);
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    expect((await patch({ prices: [single] })).prices).toMatchObject([single]);
    expect((await c.send('POST', publish, {})).statusCode).toBe(200);

    const visitor = h.browser();
    const see = async () =>
      (await visitor.request('GET', `/v1/creators/${c.handle}/posts?slug=demo`)).json().items[0];
    const view = await see();
    expect(JSON.stringify(view)).not.toContain('Geheime');
    expect(view).toMatchObject({
      has_access: false,
      blocks: [...text('Offener Anriss'), ...text('Offener Schluss')],
      media: [{ id: free }],
      locked: {
        blurred_images: [{ media_id: shut }],
        placeholder_line_lengths: [13],
        hidden_media_count: 1,
        message: 'Mit allen Skizzen',
        // CHF 4 einmalig ist günstiger als CHF 5 im Monat.
        cheapest_offer: { kind: 'purchase', price: { amount_minor: 400 }, action_label: 'Freischalten' },
      },
    });
    const picture = async (id: string) =>
      (await visitor.request('GET', `/v1/images/${id}/display`)).statusCode;
    expect([await picture(free), await picture(shut)]).toEqual([200, 404]);
    const row = await h.db.posts.findUniqueOrThrow({ where: { id: draft.id } });
    expect(row.search_text).toBe('Offener Anriss\nOffener Schluss');

    // V-7: Der neue Preis gilt sofort, der alte bleibt in der Geschichte.
    await patch({ prices: [CHF(700, 'once')] });
    expect((await see()).locked.cheapest_offer).toMatchObject({ kind: 'tier', price: { amount_minor: 500 } });
    expect(await h.db.prices.count({ where: { post_id: draft.id } })).toBe(2);

    // M-8: «nur Titel» verrät nichts, «verborgen» auch den Titel nicht.
    await patch({ locked_visibility: 'title_only' });
    await h.db.posts.update({ where: { id: draft.id }, data: { excerpt: 'Vertrauliche Kurzfassung' } });
    expect(await see()).toMatchObject({
      excerpt: null,
      blocks: [],
      media: [],
      locked: { blurred_images: [], placeholder_line_lengths: [], hidden_media_count: 0 },
    });
    expect(await picture(free)).toBe(404);
    await patch({ locked_visibility: 'hidden' });
    expect(await see()).toBeUndefined();

    // Für alle: nichts ist mehr gesperrt, der Preis endet. Danach zu ist wieder alles zu.
    const open = await patch({ access: [{ kind: 'public' }] });
    expect(open.prices).toEqual([]);
    expect(open.media.map((m: { is_locked: boolean }) => m.is_locked)).toEqual([false, false]);
    const closed = await patch({ access: [{ kind: 'follower' }] });
    expect(closed.media.map((m: { is_locked: boolean }) => m.is_locked)).toEqual([true, true]);
    const nothing = {
      blocks: text('Frei').concat({ kind: 'paywall_start', content: {} } as never),
      media: [],
      type: 'text',
    };
    expect((await c.send('PATCH', `/v1/posts/${draft.id}`, nothing)).json().errors).toMatchObject([
      { field: 'blocks', code: 'nothing_locked' },
    ]);
  });

  it('liefert Audio und Dateien nur mit Zugang und über kurzlebige Links', async () => {
    const c = await online();
    await paid(c);
    const upload = async (kind: string, file_name: string, mime_type: string, more = {}) =>
      c.send('POST', '/v1/media', { kind, purpose: 'content', file_name, mime_type, size_bytes: 3, ...more });
    expect((await upload('file', 'virus.exe', 'application/octet-stream')).json().errors).toMatchObject([
      { field: 'mime_type', code: 'unsupported' },
    ]);
    expect((await upload('audio', 'a.txt', 'text/plain')).statusCode).toBe(422);
    const ready = async (...args: Parameters<typeof upload>) => {
      const { media_id } = (await upload(...args)).json();
      const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
      expect(code(await c.send('POST', `/v1/media/${media_id}/complete`))).toEqual([
        409,
        'upload_incomplete',
      ]);
      h.files.set(storage_key!, Buffer.from('abc'));
      const done = await c.send('POST', `/v1/media/${media_id}/complete`);
      expect([done.statusCode, done.json().status]).toEqual([202, 'processing']);
      await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
      return media_id as string;
    };
    const song = await ready('audio', 'lied.mp3', 'audio/mpeg', { duration_ms: 90_000 });
    const cover = await image(c);
    const notes = await ready('file', 'Noten für dich.pdf', 'application/pdf');
    const secret = await ready('file', 'Überraschung.zip', 'application/zip');
    await post(c, {
      type: 'audio',
      title: 'Lied',
      blocks: [],
      media: [
        { media_id: song, is_locked: true, title: 'Nachtfahrt', cover_media_id: cover },
        { media_id: notes, is_locked: false, title: 'Noten für Klavier' },
        { media_id: secret, is_locked: true, show_file_details: false },
      ],
      access: [{ kind: 'follower' }],
    });
    const fan = await h.signIn(`hoerer-${c.handle}@example.com`);
    const visitor = h.browser();
    const [view] = (await visitor.request('GET', `/v1/creators/${c.handle}/posts?slug=lied`)).json().items;
    expect(JSON.stringify(view)).not.toMatch(/Überraschung|lied\.mp3|Nachtfahrt/);
    expect(view).toMatchObject({
      media: [{ id: notes, kind: 'file', title: 'Noten für Klavier', cover_media_id: null }],
      locked: {
        cover_media_id: cover,
        duration_ms: 90_000,
        hidden_media_count: 2,
        files: [{ name: null, size_bytes: null }],
      },
    });
    const link = (client: Pick<Creator, 'request'>, id: string, origin?: string) =>
      client.request('POST', `/v1/media/${id}/link`, undefined, origin ? { origin } : {});
    expect((await link(visitor, song)).statusCode).toBe(404);
    expect((await link(visitor, notes)).json().url).toContain(encodeURIComponent('Noten für Klavier.pdf'));
    // Das Cover ist gesperrt wie sein Audio: Ohne Zugang gibt es nur die unkenntliche Fassung.
    const art = async (client: Pick<Creator, 'request'>, variant: string) =>
      (await client.request('GET', `/v1/images/${cover}/${variant}`)).statusCode;
    expect([await art(visitor, 'display'), await art(visitor, 'blur')]).toEqual([404, 200]);
    expect((await link(c, secret)).statusCode).toBe(200);
    await fan.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect((await link(fan, song)).statusCode).toBe(200);
    expect(await art(fan, 'display')).toBe(200);
    // Ein Cover gehört zu einem Audio und ist ein eigenes Bild.
    const wrong = (media: object) =>
      c.send('POST', '/v1/posts', { type: 'text', title: 'x', media: [media] });
    for (const media of [
      { media_id: notes, is_locked: false, cover_media_id: cover },
      { media_id: song, is_locked: false, cover_media_id: notes },
    ])
      expect(code(await wrong(media))).toEqual([422, 'invalid_input']);
    // Von der Seite des Creators aus, aber nicht von fremden Seiten.
    const web = new URL(h.app.ctx.env.WEB_ORIGIN);
    expect((await link(fan, song, `${web.protocol}//${c.handle}.${web.host}`)).statusCode).toBe(200);
    for (const origin of ['https://fremd.example', `${web.protocol}//fremd${web.host}`, 'null'])
      expect(code(await link(fan, song, origin))).toEqual([403, 'origin_mismatch']);
    // Bilder liefert weiterhin nur die eigene Adresse aus.
    expect((await link(c, await image(c))).statusCode).toBe(404);
  });

  it('lässt abstimmen und schützt abgegebene Stimmen', async () => {
    const c = await online();
    const poll = { question: 'Was als Nächstes?', options: ['Lied', 'Video'], multiple_choice: false };
    const live = await post(c, {
      type: 'poll',
      title: 'Umfrage',
      blocks: [],
      poll,
      access: [{ kind: 'follower' }],
    });
    const [first, second] = live.poll.options.map((o: { id: string }) => o.id);
    const vote = (client: Pick<Creator, 'request'>, option_ids: string[]) =>
      client.request('PUT', `/v1/posts/${live.id}/vote`, { option_ids });
    const fan = await h.signIn(`waehler-${c.handle}@example.com`);
    const read = async (client: Pick<Creator, 'request'>) =>
      (await client.request('GET', `/v1/creators/${c.handle}/posts?slug=umfrage`)).json().items[0].poll;
    expect(await read(fan)).toBeNull();
    expect((await vote(fan, [first])).statusCode).toBe(404);
    await fan.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    // Vor der eigenen Stimme bleibt das Ergebnis verborgen.
    expect((await read(fan)).options).toMatchObject([{ votes: null }, { votes: null }]);
    expect((await vote(fan, [first, second])).statusCode).toBe(422);
    expect((await vote(fan, [randomUUID()])).statusCode).toBe(422);
    await Promise.all([vote(fan, [first]), vote(fan, [second])]);
    expect(await h.db.poll_votes.count({ where: { post_id: live.id } })).toBe(1);
    expect((await vote(fan, [second])).json()).toMatchObject({
      options: [{ votes: 0 }, { votes: 1 }],
      my_option_ids: [second],
    });

    const change = (data: object) => c.send('PATCH', `/v1/posts/${live.id}`, { poll: { ...poll, ...data } });
    expect(code(await change({ options: ['Lied', 'Podcast'] }))).toEqual([409, 'poll_has_votes']);
    expect((await change({ closes_at: '2026-01-01T00:00:00Z' })).statusCode).toBe(200);
    expect(code(await vote(fan, [first]))).toEqual([409, 'poll_closed']);
  });

  it('zeigt den Link nur mit Zugang', async () => {
    const c = await online();
    const body = { type: 'link', title: 'Playlist', blocks: [], access: [{ kind: 'follower' }] };
    expect((await c.send('POST', '/v1/posts', { ...body, link_url: 'javascript:alert(1)' })).statusCode).toBe(
      422,
    );
    expect((await c.send('POST', '/v1/posts', body)).json().errors).toMatchObject([
      { field: 'link_url', code: 'missing' },
    ]);
    await post(c, { ...body, link_url: 'https://example.com/liste' });
    const list = await h.browser().request('GET', `/v1/creators/${c.handle}/posts?slug=playlist`);
    expect(list.body).not.toContain('example.com/liste');
  });

  it('ordnet Beiträge in Sammlungen und Serien und zeigt nur Sichtbares', async () => {
    const c = await online();
    const [first] = (await c.get('/posts')).items;
    const second = await post(c, { title: 'Folge zwei' });
    const secret = await post(c, {
      title: 'Geheim',
      access: [{ kind: 'follower' }],
      locked_visibility: 'hidden',
    });
    const draft = (await c.send('POST', '/v1/posts', { type: 'text', title: 'Entwurf' })).json();
    const all = [second.id, secret.id, draft.id, first.id];
    const made = await c.send('POST', '/v1/collections', {
      kind: 'series',
      title: 'Meine Serie',
      post_ids: all,
    });
    expect(made.statusCode).toBe(201);
    expect(made.json()).toMatchObject({ slug: 'meine-serie', post_ids: all, description: null });
    const { id } = made.json();
    const other = (
      await c.send('POST', '/v1/collections', { kind: 'collection', title: 'Meine Serie' })
    ).json();
    expect(other).toMatchObject({ slug: 'meine-serie-2', post_ids: [] });

    const visitor = h.browser();
    const see = async (path: string) =>
      (await visitor.request('GET', `/v1/creators/${c.handle}${path}`)).json();
    expect((await see('/collections')).items).toMatchObject([{ id, post_ids: [second.id, first.id] }]);
    const titles = (page: { items: { title: string }[] }) => page.items.map((i) => i.title);
    expect(titles(await see(`/posts?collection=${id}`))).toEqual(['Folge zwei', 'Erster Beitrag']);
    const start = await see(`/posts?collection=${id}&limit=1`);
    expect(titles(start)).toEqual(['Folge zwei']);
    // Verborgene Beiträge zählen weder für die Seitengrösse noch für den Cursor.
    const rest = await see(`/posts?collection=${id}&limit=1&cursor=${start.next_cursor}`);
    expect(rest.next_cursor).toBeNull();
    expect(titles(rest)).toEqual(['Erster Beitrag']);
    expect((await c.get(`/creators/${c.handle}/collections?preview_as=follower`)).items).toMatchObject([
      { post_ids: [second.id, secret.id, first.id] },
    ]);

    // Vom Beitrag aus: ans Ende der neuen, heraus aus der alten.
    const edit = await c.send('PATCH', `/v1/posts/${second.id}`, { collection_ids: [other.id] });
    expect(edit.json()).toMatchObject({ collection_ids: [other.id] });
    expect((await c.get('/collections')).items).toMatchObject([
      { id: other.id, post_ids: [second.id] },
      { id, post_ids: [secret.id, draft.id, first.id] },
    ]);
    const put = await c.send('PUT', `/v1/collections/${id}`, {
      kind: 'collection',
      title: 'Neuer Name',
      post_ids: [first.id],
    });
    expect(put.json()).toMatchObject({ title: 'Neuer Name', slug: 'meine-serie', post_ids: [first.id] });
    expect(
      code(
        await c.send('PUT', `/v1/collections/${id}`, {
          kind: 'series',
          title: 'x',
          post_ids: [randomUUID()],
        }),
      ),
    ).toEqual([422, 'invalid_input']);

    const stranger = await creator();
    expect((await stranger.send('DELETE', `/v1/collections/${id}`)).statusCode).toBe(404);
    expect(
      code(await stranger.send('POST', '/v1/posts', { type: 'text', title: 'x', collection_ids: [id] })),
    ).toEqual([422, 'invalid_input']);
    expect((await c.send('DELETE', `/v1/collections/${id}`)).statusCode).toBe(204);
    expect((await c.get(`/posts/${first.id}/draft`)).collection_ids).toEqual([]);
  });

  it('findet über Schlagworte und Text, ohne Gesperrtes zu verraten', async () => {
    const c = await online();
    const [first] = (await c.get('/posts')).items;
    const tag = (id: string, tags: string[]) => c.send('PATCH', `/v1/posts/${id}`, { tags });
    expect((await tag(first.id, ['Studio', 'Zürich', 'studio'])).json().tags).toEqual(['Studio', 'Zürich']);
    const locked = await post(c, {
      title: 'Zweiter',
      tags: ['STUDIO'],
      access: [{ kind: 'follower' }],
      blocks: [
        ...text('Gitarre im Anriss'),
        { kind: 'paywall_start', content: {} },
        ...text('Schlagzeug im Rest'),
      ],
    });
    expect(locked.tags).toEqual(['Studio']);
    expect((await c.get('/tags')).items).toMatchObject([
      { name: 'Zürich', post_count: 1 },
      { name: 'Studio', post_count: 2 },
    ]);
    const visitor = h.browser();
    const find = async (query: string) =>
      (await visitor.request('GET', `/v1/creators/${c.handle}/posts?${new URLSearchParams(query)}`))
        .json()
        .items.map((i: { title: string }) => i.title);
    expect(await find('tag=studio')).toEqual(['Zweiter', 'Erster Beitrag']);
    expect(await find('tag=zürich')).toEqual(['Erster Beitrag']);
    expect(await find('query=gitar')).toEqual(['Zweiter']);
    expect(await find('query=schlagzeug')).toEqual([]);
    expect(await find("query=' & | !")).toEqual([]);
    await c.send('PATCH', `/v1/posts/${locked.id}`, { locked_visibility: 'title_only' });
    expect(await find('query=gitarre')).toEqual([]);
    expect(await find('query=zweiter')).toEqual(['Zweiter']);
    expect((await c.get('/posts?query=zür')).items).toMatchObject([{ id: first.id }]);

    await tag(first.id, []);
    expect((await c.get('/tags')).items).toMatchObject([{ name: 'Studio' }]);
    expect(
      code(
        await tag(
          first.id,
          Array.from({ length: 11 }, (_, i) => `t${i}`),
        ),
      ),
    ).toEqual([422, 'invalid_input']);
  });

  it('speichert Vorlagen und Startwerte für Zugang und Preis', async () => {
    const c = await online();
    const sales = {
      access: [{ kind: 'tier', tier_id: c.tier.id }, { kind: 'purchase' }],
      prices: [CHF(700, 'once')],
      locked_visibility: 'title_only',
    };
    const made = await c.send('POST', '/v1/pricing-templates', { name: 'Demo', ...sales });
    expect(made.statusCode).toBe(201);
    const { id } = made.json();
    expect((await c.get('/pricing-templates')).items).toMatchObject([{ id, name: 'Demo', ...sales }]);
    const again = { name: 'demo', access: [{ kind: 'public' }], prices: [] };
    expect(code(await c.send('POST', '/v1/pricing-templates', again))).toEqual([409, 'template_name_taken']);
    const put = await c.send('PUT', `/v1/pricing-templates/${id}`, again);
    expect(put.json()).toMatchObject({ ...again, locked_visibility: null });

    const other = await creator();
    expect((await other.send('DELETE', `/v1/pricing-templates/${id}`)).statusCode).toBe(404);
    expect(code(await other.send('POST', '/v1/pricing-templates', { name: 'x', ...sales }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await other.send('PATCH', '/v1/creators/me', { post_defaults: sales }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect((await c.send('PATCH', '/v1/creators/me', { post_defaults: sales })).json().post_defaults).toEqual(
      sales,
    );
    expect((await c.send('PATCH', '/v1/creators/me', { post_defaults: {} })).json().post_defaults).toEqual(
      {},
    );
    expect((await c.send('DELETE', `/v1/pricing-templates/${id}`)).statusCode).toBe(204);
  });

  it('ändert Zugang und Preis mehrerer Beiträge, jeden für sich', async () => {
    const c = await online();
    const make = async (title: string) =>
      (
        await c.send('POST', '/v1/posts', {
          type: 'text',
          title,
          blocks: [{ kind: 'paragraph', content: { text: 'Anriss' } }],
        })
      ).json().id as string;
    const [a, b] = [await make('Eins'), await make('Zwei')];
    const other = await creator();
    const foreign = (
      await other.send('POST', '/v1/posts', {
        type: 'text',
        title: 'Fremd',
        blocks: [{ kind: 'paragraph', content: { text: 'x' } }],
      })
    ).json().id as string;
    const bulk = (body: object) => c.send('PATCH', '/v1/posts', body);

    const single = { access: [{ kind: 'purchase' }], prices: [CHF(500, 'once')] };
    const done = await bulk({ post_ids: [a, foreign, b, a], ...single });
    expect(done.json()).toEqual({ updated: 2, failed: [{ id: foreign, code: 'not_found' }] });
    for (const id of [a, b]) {
      expect(await c.get(`/posts/${id}/draft`)).toMatchObject({
        access: [{ kind: 'purchase' }],
        prices: [{ amount_minor: 500 }],
        locked_visibility: 'blurred',
        blocks: [{ is_locked: true }],
      });
    }
    expect((await other.get(`/posts/${foreign}/draft`)).access).toMatchObject([{ kind: 'public' }]);

    const { id: pricing_template_id } = (
      await c.send('POST', '/v1/pricing-templates', {
        name: 'Mitglieder',
        access: [{ kind: 'tier', tier_id: c.tier.id }],
        prices: [],
        locked_visibility: 'title_only',
      })
    ).json();
    expect((await bulk({ post_ids: [a], pricing_template_id })).json()).toEqual({ updated: 1, failed: [] });
    expect(await c.get(`/posts/${a}/draft`)).toMatchObject({
      access: [{ kind: 'tier', tier_id: c.tier.id }],
      prices: [],
      locked_visibility: 'title_only',
    });
    expect((await bulk({ post_ids: [a], pricing_template_id: a })).statusCode).toBe(422);
    expect((await bulk({ post_ids: [a], access: [{ kind: 'tier', tier_id: a }] })).statusCode).toBe(422);
    expect((await bulk({ post_ids: [] })).statusCode).toBe(422);
  });

  it('richtet Stärke und Angaben des Milchglases nach Beitrag und Seite', async () => {
    const c = await online();
    const media_id = await image(c);
    for (const kind of ['blur_light', 'blur_strong']) {
      const storage_key = `images/${media_id}/${kind}.webp`;
      h.files.set(storage_key, Buffer.from(kind));
      await h.db.media_variants.create({ data: { media_id, kind, storage_key, mime_type: 'image/webp' } });
    }
    const made = await post(c, {
      type: 'image',
      access: [{ kind: 'follower' }],
      media: [{ media_id, is_locked: true }],
    });
    const visitor = h.browser();
    const blur = async (who: Pick<Creator, 'request'> = visitor, query = '') =>
      (await who.request('GET', `/v1/images/${media_id}/blur${query}`)).body;
    const locked = async () =>
      (await visitor.request('GET', `/v1/creators/${c.handle}/posts?slug=${made.slug}`)).json().items[0]
        .locked;
    expect(await blur()).toBe('blur_medium');
    expect(await locked()).toMatchObject({ hidden_media_count: 1 });

    const page = { blur: 'strong', teaser_length: 280, show: ['title', 'date'] };
    expect((await c.send('PATCH', '/v1/creators/me', { preview_defaults: page })).statusCode).toBe(200);
    expect(await blur()).toBe('blur_strong');
    expect(await locked()).toMatchObject({ hidden_media_count: 0, duration_ms: null });
    const own = { ...page, blur: 'light', show: ['media_count'] };
    const edit = (preview_settings: object | null) =>
      c.send('PATCH', `/v1/posts/${made.id}`, { preview_settings });
    expect((await edit(own)).json().preview_settings).toEqual(own);
    expect(await blur()).toBe('blur_light');
    expect(await locked()).toMatchObject({ hidden_media_count: 1 });
    // Eine andere Stärke ansehen darf nur der Creator.
    expect(await blur(c, '?blur=strong')).toBe('blur_strong');
    expect(await blur(visitor, '?blur=strong')).toBe('blur_light');
    expect((await edit(null)).json().preview_settings).toBeNull();
    expect(await blur()).toBe('blur_strong');
  });

  it('öffnet einen Beitrag für Stufen später für alle (I-4)', async () => {
    const c = await online();
    await paid(c);
    const rank = (
      await c.send('POST', '/v1/tiers', {
        name: 'Alles',
        prices: [CHF(3000)],
        benefits: ['A'],
        status: 'published',
      })
    ).json();
    const day = (n: number) => new Date(Date.now() + n * 24 * 3600_000).toISOString();
    const tier = (tier_id: string, more = {}) => ({ kind: 'tier', tier_id, ...more });
    const made = await post(c, {
      blocks: [{ kind: 'paragraph', content: { text: 'Nur für die höchste Stufe.' } }],
      access: [
        tier(rank.id),
        tier(c.tier.id, { available_from: day(3) }),
        { kind: 'public', available_from: day(7) },
      ],
    });
    const see = async (as = '') =>
      (
        await (as ? c : h.browser()).request(
          'GET',
          `/v1/creators/${c.handle}/posts?slug=${made.slug}${as && `&preview_as=${as}`}`,
        )
      ).json().items[0];
    expect(await see()).toMatchObject({
      has_access: false,
      blocks: [],
      locked: { opens: { kind: 'tier', tier_name: c.tier.name } },
    });
    expect((await see(`tier&tier_id=${rank.id}`)).has_access).toBe(true);
    expect((await see(`tier&tier_id=${c.tier.id}`)).has_access).toBe(false);

    const at = (days: number) =>
      h.db
        .$executeRaw`update post_access_rules set available_from = available_from + ${days} * interval '1 day'
        where post_id = ${made.id}::uuid`;
    await at(-4);
    expect((await see(`tier&tier_id=${c.tier.id}`)).has_access).toBe(true);
    expect(await see()).toMatchObject({ has_access: false, locked: { opens: { kind: 'public' } } });
    await at(-4);
    expect(await see()).toMatchObject({ has_access: true, locked: null });

    const patch = (access: object[]) => c.send('PATCH', `/v1/posts/${made.id}`, { access });
    // Von Anfang an muss jemand hineinkommen, und ein Kauf gilt sofort.
    expect((await patch([{ kind: 'public', available_from: day(1) }])).statusCode).toBe(422);
    expect((await patch([tier(rank.id), { kind: 'purchase', available_from: day(1) }])).statusCode).toBe(422);
    expect((await patch([tier(rank.id), { kind: 'follower', available_from: day(1) }])).statusCode).toBe(200);
    expect((await see()).has_access).toBe(false);
    expect((await patch([tier(rank.id), { kind: 'public', available_from: day(-1) }])).json().access).toEqual(
      [{ kind: 'public', tier_id: null, available_from: null }],
    );
  });

  it('zeigt ohne Paywall-Marke den Anfang des Textes, so lang wie eingestellt (M-7)', async () => {
    const c = await online();
    const text = 'Am Anfang steht ein Satz. '.repeat(20).trim();
    const made = await post(c, {
      blocks: [{ kind: 'paragraph', content: { text } }],
      access: [{ kind: 'follower' }],
    });
    const see = async () =>
      (await h.browser().request('GET', `/v1/creators/${c.handle}/posts?slug=${made.slug}`)).json().items[0];
    expect((await see()).blocks).toEqual([]);
    const glass = { blur: 'medium', teaser_length: 140, show: [] };
    await c.send('PATCH', '/v1/creators/me', { preview_defaults: glass });
    const [block, ...more] = (await see()).blocks;
    expect(more).toEqual([]);
    expect(block.content.text).toMatch(/^Am Anfang .*…$/);
    expect(block.content.text.length).toBeLessThanOrEqual(141);

    // Mit einer Marke im Text gilt diese, bei «Nur Titel» gibt es keinen Anriss.
    await c.send('PATCH', `/v1/posts/${made.id}`, { locked_visibility: 'title_only' });
    expect((await see()).blocks).toEqual([]);
    await c.send('PATCH', `/v1/posts/${made.id}`, {
      locked_visibility: 'blurred',
      blocks: [
        { kind: 'paragraph', content: { text: 'Frei.' } },
        { kind: 'paywall_start', content: {} },
        { kind: 'paragraph', content: { text } },
      ],
    });
    expect((await see()).blocks).toMatchObject([{ content: { text: 'Frei.' } }]);
  });

  it('blättert in der Reihenfolge des Erscheinens', async () => {
    const c = await online();
    for (const title of ['Zwei', 'Drei']) await post(c, { title });
    const read = async (query: string) =>
      (await h.browser().request('GET', `/v1/creators/${c.handle}/posts?limit=2${query}`)).json();
    const page = await read('');
    expect(page.items.map((i: { title: string }) => i.title)).toEqual(['Drei', 'Zwei']);
    const next = await read(`&cursor=${page.next_cursor}`);
    expect(next.items.map((i: { title: string }) => i.title)).toEqual(['Erster Beitrag']);
    expect(next.next_cursor).toBeNull();
    expect(code(await h.browser().request('GET', `/v1/creators/${c.handle}/posts?cursor=xx`))).toEqual([
      400,
      'bad_request',
    ]);
  });
});

describe('Auszahlung und Übersicht', () => {
  it('zeigt den nächsten Schritt je Seite und zählt nur bestätigte Verkäufe, auch vor dem aktuellen Monat', async () => {
    const c = await online();
    const step = async () => (await c.get('/studio/home')).first_sale;
    const enable = async (feature: string, enabled: boolean) =>
      expect((await c.send('PATCH', `/v1/creators/me/features/${feature}`, { enabled })).statusCode).toBe(
        200,
      );
    await enable('tips', false);
    expect(await step()).toBe('payout');
    await enable('memberships', false);
    expect(await step()).toBe('offer');
    await paid(c);
    expect(await step()).toBe('offer');
    await enable('tips', true);
    expect(await step()).toBe('preview');

    const user_id = (await h.signIn('fan-sale@example.test')).user.id;
    const sale = { user_id, creator_id: c.id, currency: 'CHF' };
    const order = await h.db.orders.create({ data: { ...sale, status: 'paid', total_minor: 500 } });
    const payment = await h.db.payments.create({
      data: { ...sale, order_id: order.id, method: 'card', gross_minor: 500, status: 'processing' },
    });
    expect(await step()).toBe('preview');
    const change = (status: string) =>
      h.db.payments.update({
        where: { id: payment.id },
        data: { status, paid_at: new Date('2024-01-01T12:00:00Z') },
      });
    await change('succeeded');
    expect(await c.get('/studio/home')).toMatchObject({
      first_sale: 'confirmed',
      revenue_month: [{ amount_minor: 0, currency: 'CHF' }],
    });
    expect((await (await online()).get('/studio/home')).first_sale).toBe('payout');
    await change('partially_refunded');
    expect(await step()).toBe('confirmed');
    await change('refunded');
    expect(await step()).toBe('preview');
  });

  it('legt ein Konto an und übernimmt den Stand von Stripe', async () => {
    const c = await online();
    const body = { country: 'CH', payout_currency: 'CHF' };
    expect(await c.get('/payout-account')).toMatchObject({ status: 'not_started', country: null });
    expect(code(await c.send('POST', '/v1/payout-account/link'))).toEqual([409, 'payout_not_started']);
    expect(code(await c.send('POST', '/v1/payout-account', { ...body, payout_currency: 'USD' }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect((await c.get('/studio/home')).tasks).toMatchObject([{ kind: 'payout_requirements' }]);

    created.length = 0;
    const started = await c.send('POST', '/v1/payout-account', body);
    expect([started.statusCode, started.json().url]).toEqual([
      201,
      `https://connect.stripe.com/setup/creator/acct_${c.id}`,
    ]);
    await c.send('POST', '/v1/payout-account', body);
    expect(created).toHaveLength(1);
    expect((await c.send('POST', '/v1/payout-account/link')).statusCode).toBe(200);

    stripe = { active: false, requirements: ['Bankkonto'] };
    expect(await c.get('/payout-account')).toMatchObject({
      status: 'requirements_due',
      requirements_due: ['Bankkonto'],
    });

    const monthly = await c.send('PATCH', '/v1/payout-account', { payout_interval: 'monthly' });
    expect(monthly.json().payout_interval).toBe('monthly');
    expect(intervals).toEqual([]);

    const notify = (signature: string) =>
      h.app.inject({
        method: 'POST',
        url: '/webhooks/stripe/accounts',
        headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        payload: JSON.stringify({ id: `acct_${c.id}` }),
      });
    stripe = { active: true, requirements: [] };
    expect((await notify('schlecht')).statusCode).toBe(401);
    expect((await c.get('/creators/me/publish-state')).paid_offers_visible).toBe(false);
    expect((await notify('gut')).statusCode).toBe(200);
    expect(await c.get('/payout-account')).toMatchObject({ status: 'active', payout_interval: 'monthly' });
    // Der vor der Freigabe gewählte Rhythmus gilt mit der Freigabe, genau einmal.
    expect((await notify('gut')).statusCode).toBe(200);
    expect(intervals).toEqual([[`acct_${c.id}`, 'monthly']]);
    expect(await c.get('/creators/me/publish-state')).toMatchObject({ paid_offers_visible: true });
    expect(await c.get('/studio/home')).toMatchObject({
      revenue_today: [{ amount_minor: 0, currency: 'CHF' }],
      new_members_month: 0,
      tasks: [],
    });
  });

  it('zählt nur Angaben, die Stripe jetzt vom Creator braucht', () => {
    const entry = (
      description: string,
      status: string,
      awaiting_action_from: 'user' | 'stripe' = 'user',
    ) => ({
      description,
      awaiting_action_from,
      minimum_deadline: { status },
    });
    expect(
      openRequirements([
        entry('a', 'past_due'),
        entry('b', 'currently_due'),
        entry('c', 'eventually_due'),
        entry('d', 'past_due', 'stripe'),
      ]),
    ).toEqual(['a', 'b']);
  });

  it('nimmt den Hinweis weg, sobald Stripe nichts mehr braucht, auch ohne Meldung von Stripe', async () => {
    const c = await online();
    await c.send('POST', '/v1/payout-account', { country: 'CH', payout_currency: 'CHF' });
    const document = 'identity.individual.documents.primary_verification';
    stripe = { active: true, requirements: [document] };
    expect(await c.get('/payout-account')).toMatchObject({ status: 'active', requirements_due: [document] });
    expect((await c.get('/studio/home')).tasks).toMatchObject([
      { title: 'Stripe braucht noch Angaben für die Auszahlung: Ausweis' },
    ]);
    stripe = { active: true, requirements: [] };
    await h.app.ctx.redis.del(`payout-sync:acct_${c.id}`);
    expect(await c.get('/payout-account')).toMatchObject({ status: 'active', requirements_due: [] });
    expect((await c.get('/studio/home')).tasks).toEqual([]);
  });

  it('führt die Auszahlung unter 18 über die gesetzliche Vertretung und ab 18 über ein eigenes Konto', async () => {
    const c = await creator({ minor: true });
    await secondFactor(c);
    const consent = await h.db.guardian_consents.update({
      where: { creator_id: c.id, status: 'requested' },
      data: { status: 'granted', decided_at: new Date(), identity_verified_at: new Date() },
    });
    created.length = 0;
    stripe = { active: false, requirements: ['Bankkonto'] };
    const body = { country: 'DE', payout_currency: 'EUR' };
    const invited = { url: null, sent_to: 'ada@example.com' };
    expect((await c.send('POST', '/v1/payout-account', body)).json()).toEqual(invited);
    expect(created).toMatchObject([{ holder: 'guardian', email: 'ada@example.com', country: 'DE' }]);
    expect(h.jobs.at(-1)).toEqual(['guardian_payout', consent.id]);
    expect((await c.send('POST', '/v1/payout-account/link')).json()).toEqual(invited);
    expect((await c.send('POST', '/v1/payout-account', body)).json()).toEqual(invited);
    expect(created).toHaveLength(1);
    expect(await c.get('/payout-account')).toMatchObject({ holder: 'guardian', status: 'requirements_due' });

    const link = (purpose: string, expires_at = new Date(Date.now() + 60_000)) =>
      h.createLink('ada@example.com', { purpose, guardian_consent_id: consent.id, expires_at });
    const guardian = h.browser();
    const ask = (action: 'view' | 'link', token: string) =>
      guardian.request('POST', `/v1/guardian-payouts/${action}`, { token });
    for (const token of [
      'falsch',
      await link('guardian_consent'),
      await link('guardian_payout', new Date(0)),
    ]) {
      expect(code(await ask('view', token))).toEqual([422, 'link_invalid']);
      expect(code(await ask('link', token))).toEqual([422, 'link_invalid']);
    }
    const token = await link('guardian_payout');
    expect((await ask('view', token)).json()).toEqual({
      creator_name: 'Mira Vale',
      status: 'requirements_due',
    });
    expect((await ask('link', token)).json()).toEqual({
      url: `https://connect.stripe.com/setup/guardian/acct_guardian_${c.id}`,
    });
    // Zurück von Stripe gilt der neue Stand sofort, und der Link öffnet das Konto nicht mehr.
    stripe = { active: true, requirements: [] };
    expect((await ask('view', token)).json()).toMatchObject({ status: 'active' });
    expect(code(await ask('link', token))).toEqual([409, 'payout_active']);
    expect(await c.get('/creators/me/publish-state')).toMatchObject({ paid_offers_visible: true });

    await h.db.users.update({ where: { id: c.user.id }, data: { birth_date: new Date('2000-01-01') } });
    stripe = { active: false, requirements: ['Bankkonto'] };
    const own = await c.send('POST', '/v1/payout-account', { country: 'CH', payout_currency: 'CHF' });
    expect(own.json()).toEqual({
      url: `https://connect.stripe.com/setup/creator/acct_${c.id}`,
      sent_to: null,
    });
    expect(await c.get('/payout-account')).toMatchObject({
      holder: 'creator',
      status: 'requirements_due',
      country: 'CH',
      payout_currency: 'CHF',
    });
    expect(await c.get('/creators/me/publish-state')).toMatchObject({ paid_offers_visible: false });
    expect(code(await ask('view', token))).toEqual([422, 'link_invalid']);
  });
});
