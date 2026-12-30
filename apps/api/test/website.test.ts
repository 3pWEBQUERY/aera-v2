import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, it, expect } from 'vitest';
import { createHarness, type Harness } from './harness';
import { project } from '../src/lib/website';
import type { Website, EditorState, Destination } from '@aera/core/website';
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());
const path = '/v1/creators/me/website';
const doc: Website = {
  format: 1,
  type: 'portfolio',
  style: { bg: '#ffffff', ink: '#222222', color: '#0033ff', r: 10, gap: 30, font: 'news' },
  brand: 'Atelier',
  nav: [],
  foot: [],
  pages: [
    {
      id: 'home',
      slug: '',
      name: 'Start',
      blocks: [
        { id: 'intro', kind: 'hero', title: 'Mein Atelier', visible: true },
        { id: 'secret', kind: 'text', title: 'Mitgliedertext', visible: true, level: 2 },
        { id: 'private', kind: 'text', title: 'Nur im Studio', visible: false },
      ],
    },
  ],
};
it('blendet nur den vorgegebenen Beitragsbutton im Social-Profil vor der Übersetzung aus', () => {
  const site = structuredClone(doc);
  const block = site.pages[0]!.blocks[0]!;
  block.button = 'Beiträge';
  block.target = 'hub:posts';
  block.second = 'Archiv';
  block.secondTarget = 'hub:posts';
  const targets = [{ key: 'hub:posts', title: 'Beiträge', group: 'Website', path: '/beitraege' }];
  const render = () => project(site, targets, 0, (s) => s.toUpperCase()).pages[0]!.blocks[0]!;
  expect(render().button).toBe('BEITRÄGE');
  block.social = {
    variant: 'feed',
    start: 'feed',
    tabs: [{ key: 'feed' }],
    highlights: [],
    coverHeight: 410,
    phoneCoverHeight: 167,
  };
  expect(render()).toMatchObject({
    button: undefined,
    target: undefined,
    second: 'ARCHIV',
    secondTarget: 'hub:posts',
    social: { coverHeight: 410, phoneCoverHeight: 167 },
  });
  expect(block.button).toBe('Beiträge');
  block.button = 'Alle Beiträge';
  expect(render().button).toBe('ALLE BEITRÄGE');
  block.button = 'Beiträge';
  block.target = 'page:home';
  expect(render().button).toBe('BEITRÄGE');
});

it('übersetzt Titel und Text der Fusszeile und behält die Gestaltung bei', () => {
  const design = {
    ...doc,
    footerTitle: 'Atelier',
    footerText: 'Montags geöffnet',
    footerTitleColor: '#123456',
  };
  expect(project(design, [], 0, (s) => s.toUpperCase())).toMatchObject({
    footerTitle: 'ATELIER',
    footerText: 'MONTAGS GEÖFFNET',
    footerTitleColor: '#123456',
  });
});

it('ersetzt ausgeblendete oder geschützte Bereiche nicht durch automatische Listen', () => {
  const custom: Website = {
    ...doc,
    pages: [
      ...doc.pages,
      {
        id: 'fans',
        name: 'Fans',
        slug: 'fans',
        blocks: [
          { id: 'wish', kind: 'wishlist', title: 'Wünsche', visible: false },
          {
            id: 'book',
            kind: 'football',
            title: 'Vereinsheft',
            bookButton: 'Lesen',
            visible: true,
            level: 2,
          },
        ],
      },
    ],
  };
  const translate = (s: string) => (s === 'Lesen' ? 'Read' : s);
  expect(project(doc, [], 0, translate).managedAreas).toBeUndefined();
  const guest = project(custom, [], 0, translate);
  expect(guest.pages).toHaveLength(1);
  expect(guest.managedAreas).toEqual(['wishlist', 'football']);
  const member = project(custom, [], 2, translate);
  expect(member.pages[1]?.blocks).toMatchObject([{ kind: 'football', bookButton: 'Read' }]);
});

it('blendet den Stream und seine Ziele ohne passende Live-Übertragung oder Berechtigung aus', () => {
  const translate = (text: string) => text;
  const site: Website = {
    ...doc,
    nav: [{ id: 'show', label: 'Show', target: 'page:show' }],
    foot: [{ id: 'watch', label: 'Zusehen', target: 'anchor:show:video' }],
    pages: [
      ...doc.pages,
      {
        id: 'show',
        name: 'Show',
        slug: 'show',
        blocks: [
          { id: 'video', kind: 'live', title: 'Konzert', visible: true, streamPlatform: 'kick', level: 1 },
        ],
      },
    ],
  };
  for (const hidden of [
    project(site, [], 2, translate),
    project(site, [], 1, translate, [{ platform: 'twitch' }]),
    project(site, [], 0, translate, [{ platform: 'kick' }]),
  ]) {
    expect(hidden).toMatchObject({ nav: [], foot: [], managedAreas: ['live'] });
    expect(hidden.pages).toHaveLength(1);
  }
  const online = project(site, [], 1, translate, [{ platform: 'kick' }]);
  expect(online).toMatchObject({ nav: site.nav, foot: site.foot });
  expect(online.pages[1]?.blocks[0]).toMatchObject({ kind: 'live', streamPlatform: 'kick' });
});

async function setup(handle: string) {
  const client = await h.signIn(handle + '@example.test');
  const { request } = client;
  for (const [i, body] of [
    { name: handle, handle, birth_date: '1995-01-01' },
    { creator_types: ['music'] },
    { features: [{ key: 'tips', enabled: true }] },
    { accent_color: '#3057ee' },
    { kind: 'tier', tier_name: 'Studio', monthly_price: { amount_minor: 500, currency: 'CHF' } },
  ].entries()) {
    expect((await request('PUT', '/v1/onboarding/steps/' + (i + 1), body)).statusCode).toBe(200);
  }
  const c = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  await h.db.passkeys.create({
    data: { user_id: client.user.id, credential_id: Buffer.from(randomUUID()), public_key: Buffer.from('x') },
  });
  await h.db.sessions.updateMany({
    where: { user_id: client.user.id },
    data: { mfa_verified_at: new Date() },
  });
  await h.db.creators.update({
    where: { id: c.id },
    data: { status: 'published', published_at: new Date() },
  });
  const get = async () => (await request('GET', path)).json() as EditorState;
  const guest = async () => (await h.browser().request('GET', '/v1/creators/' + handle)).json();
  const publish = (site: Website | null, { basis, revision }: EditorState) =>
    request('POST', path + '/publish', { site, basis, revision });
  return { request, get, guest, publish, c };
}
it('hält das klassische Original intakt und veröffentlicht ausschliesslich freigegebene Daten', async () => {
  const { get, request, guest, publish } = await setup('atelier1');
  const original = await guest();
  const existing = () => request('GET', path + '?existing=true');
  expect((await existing()).statusCode).toBe(404);
  const old = await get();
  expect(old.live).toBeNull();
  expect((await request('PATCH', path, { revision: 0, action: 'save', site: doc })).statusCode).toBe(200);
  expect((await get()).draft).toEqual(doc);
  expect((await existing()).json().draft).toEqual(doc);
  expect((await guest()).website).toBeUndefined();
  expect((await publish(doc, old)).statusCode).toBe(409);
  const first = await get();
  expect((await publish(doc, first)).statusCode).toBe(200);
  expect((await existing()).json().live).toEqual(doc);
  const publicVersion = await guest();
  expect(publicVersion.website.site.pages[0].blocks.map((b: { title: string }) => b.title)).toEqual([
    'Mein Atelier',
  ]);
  expect(publicVersion.website).not.toHaveProperty('history');
  const second = await get();
  expect(
    (
      await request('PATCH', path, {
        revision: second.revision,
        action: 'template',
        name: 'Eigen',
        site: doc,
      })
    ).statusCode,
  ).toBe(200);
  expect((await get()).templates[0]!.site).toEqual(doc);
  const preserved = { ...doc, brand: 'Nächste Fassung' };
  expect(
    (await request('PATCH', path, { revision: (await get()).revision, action: 'save', site: preserved }))
      .statusCode,
  ).toBe(200);
  expect((await guest()).website.site.brand).toBe(doc.brand);
  expect((await publish(null, await get())).statusCode).toBe(200);
  expect((await get()).draft).toEqual(preserved);
  const back = await guest();
  expect(back.website).toBeUndefined();
  expect(back.theme).toEqual(original.theme);
  expect(back.page).toEqual(original.page);
  expect((await get()).history[0]?.site).toEqual(doc);
});
it('prüft Bildbesitz, URLs, konkurrierende Änderungen, reservierte Pfade und alte Adressen', async () => {
  const { get, request, publish, guest } = await setup('atelier2');
  const state = await get();
  const draft = (changes: object) =>
    request('PATCH', path, { revision: 0, action: 'save', site: { ...doc, ...changes } });
  expect((await draft({ logo: randomUUID() })).statusCode).toBe(422);
  expect((await draft({ article: { gift: { image: randomUUID() } } })).statusCode).toBe(422);
  expect(
    (await draft({ nav: [{ id: 'x', label: 'X', target: 'url:javascript:alert(1)' }] })).statusCode,
  ).toBe(422);
  const withPage = (slug: string) => ({
    ...doc,
    pages: [...doc.pages, { ...doc.pages[0]!, id: 'extra', slug }],
  });
  expect((await publish(withPage('forum'), state)).statusCode).toBe(422);
  expect(
    (await publish({ ...doc, nav: [{ id: 'x', label: 'X', target: 'post:' + randomUUID() }] }, state))
      .statusCode,
  ).toBe(422);
  await request('PATCH', '/v1/creators/me/theme', { accent_color: '#123456' });
  expect((await publish(doc, state)).statusCode).toBe(409);
  expect((await publish(withPage('kurstag'), await get())).statusCode).toBe(200);
  expect((await publish(withPage('workshop'), await get())).statusCode).toBe(200);
  expect((await guest()).website.aliases.kurstag).toBe('extra');
  const newPage = { ...doc.pages[0]!, slug: 'kurstag', id: 'neuerkurs' };
  const conflict = { ...doc, pages: [...withPage('workshop').pages, newPage] };
  expect((await publish(conflict, await get())).statusCode).toBe(422);
  const replaced = { ...doc, pages: [...doc.pages, newPage] };
  expect((await publish(replaced, await get())).statusCode).toBe(200);
  expect((await guest()).website.aliases).toEqual({});
});

it('zeigt Zeitpässe auch als einziges Angebot und entfernt den Link nach dem Abschalten', async () => {
  const { get, request, publish, guest, c } = await setup('zeitpass8');
  const creator_id = c.id;
  await h.db.creator_features.updateMany({ where: { creator_id }, data: { enabled: false } });
  await h.db.creator_features.upsert({
    where: { creator_id_feature: { creator_id, feature: 'posts' } },
    create: { creator_id, feature: 'posts', enabled: true },
    update: { enabled: true },
  });
  const club = { id: 'club', label: 'Zeitpässe', target: 'hub:club' };
  const site = { ...doc, nav: [club] };
  const pass = async (status: string) => {
    const prices = [{ amount_minor: 500, currency: 'CHF', model: 'fixed', billing_interval: 'once' }];
    expect((await request('PUT', '/v1/passes/24', { status, prices })).statusCode).toBe(200);
  };
  expect((await get()).targets.some((d) => d.key === club.target)).toBe(false);
  await pass('published');
  expect((await publish(site, await get())).statusCode).toBe(200);
  expect((await guest()).website.site.nav).toEqual([]);
  await h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: 'acct_zeitpass8',
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  expect((await guest()).website.site.nav).toEqual([club]);
  await pass('draft');
  expect((await guest()).website.site.nav).toEqual([]);
});

it('blendet den Kontaktlink auch im Studio aus, wenn niemand schreiben darf', async () => {
  const { get, request, guest, publish, c } = await setup('postfach9');
  const creator_id = c.id;
  await h.db.creator_features.upsert({
    where: { creator_id_feature: { creator_id, feature: 'inbox' } },
    create: { creator_id, feature: 'inbox', enabled: true },
    update: { enabled: true },
  });
  const contact = { id: 'kontakt', label: 'Nachricht', target: 'hub:message' };
  const site = { ...doc, nav: [contact] };
  expect((await publish(site, await get())).statusCode).toBe(200);
  expect((await guest()).website.site.nav).toEqual([contact]);
  await h.db.inbox_settings.upsert({
    where: { creator_id },
    create: { creator_id, who_can_write: 'nobody' },
    update: { who_can_write: 'nobody' },
  });
  expect((await get()).targets.some((d) => d.key === contact.target)).toBe(false);
  const preview = await request('POST', path + '/preview', { site, preview_as: 'visitor' });
  expect(preview.json().site.nav).toEqual([]);
  expect((await guest()).website.site.nav).toEqual([]);
});

it('zeigt das lokale Beitragsdatum und zählt nur sichtbare Kommentare lesbarer Beiträge', async () => {
  const { get, request, publish, guest, c } = await setup('zeitzone');
  const creator_id = c.id;
  await h.db.creator_features.upsert({
    where: { creator_id_feature: { creator_id, feature: 'posts' } },
    create: { creator_id, feature: 'posts', enabled: true },
    update: { enabled: true },
  });
  const create = (slug: string, kind: string, comments_enabled = true) =>
    h.db.posts.create({
      data: {
        creator_id,
        type: 'text',
        title: slug,
        slug,
        status: 'published',
        published_at: new Date('2024-12-22T23:15:00Z'),
        comments_enabled,
        post_access_rules: { create: { kind } },
      },
    });
  const post = await create('abend', 'public');
  const closed = await create('still', 'public', false);
  const locked = await create('fans', 'follower');
  await h.db.posts.update({ where: { id: locked.id }, data: { excerpt: 'Nur für Fans' } });
  await h.db.post_blocks.createMany({
    data: [
      { creator_id, post_id: post.id, position: 0, kind: 'heading', content: { text: 'Im Studio' } },
      { creator_id, post_id: post.id, position: 1, kind: 'paragraph', content: { text: 'Ein\n  neuer Tag' } },
      { creator_id, post_id: locked.id, position: 0, kind: 'paragraph', content: { text: 'Privater Text' } },
    ],
  });
  const site: Website = {
    ...doc,
    pages: [{ ...doc.pages[0]!, blocks: [{ kind: 'posts', id: 'posts', title: 'Beiträge', visible: true }] }],
  };
  const card = (targets: Destination[], id: string) => targets.find((d) => d.key === 'post:' + id);
  const first = await get();
  expect(card(first.targets, post.id)).toMatchObject({
    desc: '23.12.2024',
    dateLabel: '23. Dezember',
    excerpt: 'Im Studio Ein neuer Tag',
    likes: 0,
    comments: 0,
  });
  expect((await publish(site, first)).statusCode).toBe(200);
  await h.db.reactions.createMany({
    data: [post.id, locked.id].flatMap((post_id) =>
      ['❤️', '🔥'].map((emoji) => ({ creator_id, post_id, user_id: c.owner_user_id, emoji })),
    ),
  });
  await h.db.comments.createMany({
    data: ['visible', 'hidden'].map((status) => ({
      creator_id,
      post_id: post.id,
      user_id: c.owner_user_id,
      body: status,
      status,
    })),
  });
  await h.db.users.update({ where: { id: c.owner_user_id }, data: { time_zone: 'Europe/Berlin' } });
  const cards = (await guest()).website.targets;
  expect(card(cards, post.id)).toMatchObject({
    desc: '23.12.2024',
    dateLabel: '23. Dezember',
    excerpt: 'Im Studio Ein neuer Tag',
    likes: 2,
    comments: 1,
  });
  expect(card(cards, closed.id)).not.toHaveProperty('comments');
  expect(card(cards, locked.id)).toMatchObject({ locked: true });
  for (const property of ['comments', 'likes', 'excerpt', 'img'])
    expect(card(cards, locked.id)).not.toHaveProperty(property);
  await h.db.users.update({ where: { id: c.owner_user_id }, data: { time_zone: 'America/New_York' } });
  const preview = (await request('POST', path + '/preview', { site, preview_as: 'follower' })).json();
  expect(card(preview.targets, locked.id)).toMatchObject({
    desc: '22.12.2024',
    dateLabel: '22. Dezember',
    excerpt: 'Nur für Fans',
    likes: 2,
    comments: 0,
  });
  await h.db.page_translations.create({ data: { creator_id, locale: 'en', is_published: true } });
  const translated = (await h.browser().request('GET', '/v1/creators/zeitzone?locale=en')).json();
  expect(card(translated.website.targets, post.id)).toMatchObject({
    desc: '22/12/2024',
    dateLabel: '22 December',
  });
});

it('wechselt den hervorgehobenen Beitrag mit der Beliebtheit und zeigt das verfügbare Cover', async () => {
  const { get, publish, guest, c } = await setup('hitliste');
  const creator_id = c.id;
  await h.db.creator_features.upsert({
    where: { creator_id_feature: { creator_id, feature: 'posts' } },
    create: { creator_id, feature: 'posts', enabled: true },
    update: { enabled: true },
  });
  const create = (slug: string, day: number) =>
    h.db.posts.create({
      data: {
        creator_id,
        slug,
        title: slug,
        type: 'audio',
        status: 'published',
        published_at: new Date(Date.UTC(2024, 11, day)),
        post_access_rules: { create: { kind: 'public' } },
      },
    });
  const old = await create('intro', 8);
  const latest = await create('finale', 9);
  const asset = (kind: 'image' | 'audio') =>
    h.db.media_assets.create({
      data: {
        creator_id,
        uploaded_by: c.owner_user_id,
        kind,
        purpose: 'content',
        status: 'ready',
        storage_key: randomUUID(),
        file_name: kind,
        mime_type: kind === 'image' ? 'image/png' : 'audio/mpeg',
        size_bytes: 456,
      },
    });
  const audio = await asset('audio');
  const cover = await asset('image');
  await h.db.post_media.create({
    data: { creator_id, post_id: old.id, media_id: audio.id, cover_media_id: cover.id, position: 0 },
  });
  const block = { kind: 'post', id: 'hit', title: 'Favorit', visible: true, order: 'popular' } as const;
  const site = { ...doc, pages: [{ ...doc.pages[0]!, blocks: [block] }] };
  const cards = async () =>
    ((await guest()).website.targets as Destination[]).filter((d) => d.key.startsWith('post:'));
  const state = await get();
  expect(state.targets.find((d) => d.key === 'post:' + old.id)?.img).toBe(cover.id);
  expect((await publish(site, state)).statusCode).toBe(200);
  expect(await cards()).toMatchObject([{ title: latest.title, likes: 0 }]);
  await h.db.reactions.create({
    data: { creator_id, post_id: old.id, user_id: c.owner_user_id, emoji: '👏' },
  });
  expect(await cards()).toMatchObject([{ title: old.title, likes: 1, img: cover.id }]);
  await h.db.media_assets.update({ where: { id: cover.id }, data: { deleted_at: new Date() } });
  expect((await cards())[0]).not.toHaveProperty('img');
});

it('verlinkt Foren auch vor dem ersten Thema, ohne private Foren oder ausgeblendete Titel preiszugeben', async () => {
  const { get, request, publish, guest, c } = await setup('austausch');
  const board = (
    await request('POST', '/v1/forums', { name: 'Ideen', description: 'Platz für Fragen' })
  ).json();
  const hidden = (
    await request('POST', '/v1/forums', {
      name: 'Geheim',
      titles_public: false,
      access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'follower' })),
    })
  ).json();
  const key = 'board:' + board.id;
  const block = { id: 'forum', kind: 'forum', title: 'Diskussionen', visible: true } as const;
  const site: Website = {
    ...doc,
    pages: [{ ...doc.pages[0]!, blocks: [block, { ...block, id: 'fans', filter: 'board:' + hidden.id }] }],
  };
  expect((await publish(site, await get())).statusCode).toBe(200);
  const visible = (await guest()).website;
  expect(visible.targets).toContainEqual(
    expect.objectContaining({ key, title: 'Ideen', desc: 'Platz für Fragen', path: '/forum/' + board.slug }),
  );
  expect(JSON.stringify(visible)).not.toContain(hidden.id);
  expect(JSON.stringify(visible)).not.toContain(hidden.name);
  const topic = (
    await request('POST', '/v1/forums/' + board.id + '/threads', { type: 'text', title: 'Ideen zum Start' })
  ).json();
  expect((await guest()).website.targets).toContainEqual(
    expect.objectContaining({ key: 'thread:' + topic.id }),
  );
  await h.db.forum_threads.update({ where: { id: topic.id }, data: { status: 'blocked' } });
  const blocked = (await guest()).website;
  expect(JSON.stringify(blocked)).not.toContain(topic.id);
  expect(blocked.targets).toContainEqual(expect.objectContaining({ key }));
  const manual: Website = {
    ...doc,
    pages: [{ ...doc.pages[0]!, blocks: [{ ...block, order: 'manual', chosen: [key] }] }],
  };
  expect((await publish(manual, await get())).statusCode).toBe(200);
  expect((await guest()).website.targets).toContainEqual(expect.objectContaining({ key }));
  await h.db.forums.updateMany({ where: { creator_id: c.id }, data: { deleted_at: new Date() } });
  expect(JSON.stringify((await guest()).website)).not.toContain(board.id);
});

it('verknüpft echte Beiträge und Diskussionsseiten und übernimmt Änderungen an Titeln, Adressen und Freigaben', async () => {
  const { get, request, publish, guest, c } = await setup('atelier3');
  for (const feature of ['posts', 'forum'])
    await h.db.creator_features.upsert({
      where: { creator_id_feature: { creator_id: c.id, feature } },
      create: { creator_id: c.id, feature, enabled: true },
      update: { enabled: true },
    });
  const create = (slug: string, kind: string) =>
    h.db.posts.create({
      data: {
        creator_id: c.id,
        type: 'text',
        title: slug,
        slug,
        status: 'published',
        published_at: new Date(),
        locked_visibility: 'hidden',
        post_access_rules: { create: { kind } },
      },
    });
  const post = await create('atelierbesuch', 'public');
  const hidden = await create('hinter-den-kulissen', 'follower');
  const board = (
    await request('POST', '/v1/forums', {
      name: 'Ideen und Fragen',
      auto: { links: 'allowed', seconds_between: 0 },
    })
  ).json();
  const topic = (
    await request('POST', '/v1/forums/' + board.id + '/threads', { type: 'text', title: 'Nächster Workshop' })
  ).json();
  const first = await get();
  const nav = [post, hidden, topic].map((p, i) => ({
    id: 'l' + i,
    label: p.title,
    target: (i === 2 ? 'thread:' : 'post:') + p.id,
  }));
  const site = { ...doc, nav };
  expect(first.targets.map((d) => d.key)).toEqual(
    expect.arrayContaining(['hub:posts', 'hub:forum', ...nav.map((l) => l.target)]),
  );
  const preview = async (preview_as: string) =>
    (await request('POST', path + '/preview', { site, preview_as })).json();
  expect((await preview('visitor')).site.nav.map((l: { label: string }) => l.label)).toEqual([
    post.title,
    topic.title,
  ]);
  expect((await preview('follower')).site.nav).toHaveLength(3);
  expect((await guest()).website).toBeUndefined();
  expect((await publish(site, first)).statusCode).toBe(200);
  const visible = async () => JSON.stringify((await guest()).website);
  expect(await visible()).toContain('/forum/' + board.slug + '/' + topic.slug);
  expect(await visible()).not.toContain(hidden.title);
  await h.db.posts.update({ where: { id: post.id }, data: { slug: 'werkstatt' } });
  expect(await visible()).toContain('/beitrag/werkstatt');
  await h.db.posts.update({ where: { id: post.id }, data: { deleted_at: new Date() } });
  expect(await visible()).not.toContain(post.title);
  await h.db.creator_features.updateMany({
    where: { creator_id: c.id, feature: 'forum' },
    data: { enabled: false },
  });
  expect(await visible()).not.toContain(topic.title);
});
it('erlaubt keinen Durchgriff auf eine fremde Seite oder eine fremde Stufe', async () => {
  const { c } = await setup('atelier4');
  const { request, publish, get } = await setup('atelier5');
  const tier = await h.db.tiers.findFirstOrThrow({ where: { creator_id: c.id } });
  expect((await request('POST', path + '/preview', { site: doc, preview_as: 'tier' })).statusCode).toBe(404);
  expect(
    (await request('POST', path + '/preview', { site: doc, preview_as: 'tier', tier_id: tier.id }))
      .statusCode,
  ).toBe(404);
  const own = await get();
  expect(
    (await request('POST', path + '/preview', { site: doc, preview_as: 'visitor' })).json().site.pages[0]
      .blocks,
  ).toHaveLength(1);
  const other = await h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title: 'Fremd',
      slug: 'fremd',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'public' } },
    },
  });
  expect(
    (await publish({ ...doc, nav: [{ id: 'x', label: 'Fremd', target: 'post:' + other.id }] }, own))
      .statusCode,
  ).toBe(422);
  expect((await h.browser().request('GET', path)).statusCode).toBe(401);
});

it('zeigt nur freigegebene Diskussionen und Chatnachrichten der gewählten Rolle, ohne sie als gelesen zu markieren', async () => {
  const { request, c, get, publish, guest } = await setup('community6');
  const other = await setup('community7');
  const create = async (route: string, body: object) => {
    const response = await request('POST', '/v1' + route, body);
    expect(response.statusCode, response.body).toBe(201);
    return response.json();
  };
  const text = (value: string) => [{ kind: 'paragraph', content: { text: value } }];
  const tier = await h.db.tiers.findFirstOrThrow({ where: { creator_id: c.id } });
  const foreign = await h.db.tiers.findFirstOrThrow({ where: { creator_id: other.c.id } });
  const forum = await create('/forums', {
    name: 'Werkstatt',
    auto: { seconds_between: 0 },
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'tier', tier_id: tier.id })),
  });
  const topic = await create('/forums/' + forum.id + '/threads', {
    type: 'text',
    title: 'Projekt',
    blocks: text('Neues Modell'),
  });
  await create('/threads/' + topic.id + '/comments', { blocks: text('Meine Antwort') });
  const chat = await create('/forums', { kind: 'chat', name: 'Plaudern' });
  const message = await create('/chats/' + chat.id + '/messages', { blocks: text('Hallo aus dem Chat') });
  await h.db.forums.updateMany({ where: { creator_id: c.id }, data: { titles_public: false } });
  const topicLink = { id: 'thema', label: 'Projekt', target: 'thread:' + topic.id };
  const chatLink = { id: 'chat', label: 'Plaudern', target: 'room:' + chat.id };
  const site = { ...doc, nav: [topicLink, chatLink] };
  const previewNav = async (preview_as: string, tier_id?: string) =>
    (await request('POST', path + '/preview', { site, preview_as, tier_id })).json().site.nav;
  expect((await publish(site, await get())).statusCode).toBe(200);
  expect((await guest()).website.site.nav).toEqual([]);
  expect(await previewNav('visitor')).toEqual([]);
  expect(await previewNav('follower')).toEqual([chatLink]);
  expect(await previewNav('tier', tier.id)).toEqual(site.nav);
  const preview = path + '/community/';
  const detail = preview + forum.id + '?thread_id=' + topic.id;
  const channel = preview + chat.id;
  const read = (url: string) => request('GET', url);
  expect((await read(detail)).json()).toMatchObject({
    thread: { title: 'Projekt', blocks: text('Neues Modell') },
    comments: [{ blocks: text('Meine Antwort') }],
  });
  expect((await read(detail + '&preview_as=visitor')).statusCode).toBe(404);
  expect((await read(detail + '&preview_as=follower')).statusCode).toBe(404);
  expect((await read(detail + '&preview_as=tier&tier_id=' + tier.id)).statusCode).toBe(200);
  expect((await read(detail + '&preview_as=tier&tier_id=' + foreign.id)).statusCode).toBe(404);
  expect((await other.request('GET', detail)).statusCode).toBe(404);
  expect((await read(channel + '?thread_id=' + topic.id)).statusCode).toBe(404);
  expect((await read(channel + '?preview_as=visitor')).statusCode).toBe(404);
  expect((await read(channel + '?preview_as=follower')).json()).toMatchObject({
    messages: [{ blocks: text('Hallo aus dem Chat') }],
  });
  expect((await read(channel)).statusCode).toBe(200);
  expect(await h.db.chat_reads.count({ where: { forum_id: chat.id } })).toBe(0);
  await h.db.forum_comments.update({ where: { id: message.id }, data: { status: 'removed' } });
  expect((await read(channel + '?preview_as=follower')).json().messages).toEqual([]);
  await h.db.forum_threads.update({ where: { id: topic.id }, data: { status: 'blocked' } });
  expect((await read(detail)).statusCode).toBe(404);
});

it('entfernt die leere Einzelkarte einschliesslich Seite und Menü erst nach Rollenprüfung', () => {
  const target = 'post:' + randomUUID();
  const site: Website = {
    ...doc,
    nav: [{ id: 'news', label: 'News', target: 'page:news' }],
    pages: [
      doc.pages[0]!,
      {
        id: 'news',
        slug: 'news',
        name: 'News',
        blocks: [{ id: 'card', kind: 'post', visible: true, title: '', order: 'manual', chosen: [target] }],
      },
    ],
  };
  const guest = project(site, [], 0, (s) => s);
  expect(guest.nav).toEqual([]);
  expect(guest.pages.map((p) => p.id)).toEqual(['home']);
  const member = project(
    site,
    [{ key: target, title: 'Text', path: '/beitrag/test', group: 'Beiträge' }],
    2,
    (s) => s,
  );
  expect(member.nav).toEqual(site.nav);
  expect(member.pages.map((p) => p.id)).toEqual(['home', 'news']);
});

it('liefert je Profil nur sichtbare Highlights, Kennzeichnungen, Reiter, Bildausschnitte und Pinnwände', async () => {
  const { get, request, guest, publish, c } = await setup('socialatelier');
  const create = (slug: string, kind: string) =>
    h.db.posts.create({
      data: {
        creator_id: c.id,
        type: 'text',
        slug,
        title: slug,
        sponsor_name: 'Atelier AG',
        status: 'published',
        published_at: new Date(),
        locked_visibility: 'hidden',
        post_access_rules: { create: { kind } },
      },
    });
  const post = await create('offen', 'public'),
    hidden = await create('verborgen', 'follower');
  const collection = async (title: string, post_ids: string[]) =>
    (await request('POST', '/v1/collections', { title, kind: 'collection', post_ids })).json().id;
  const good = await collection('Sammlung', [hidden.id, post.id]),
    bad = await collection('Privat', [hidden.id]);
  const forum = (await request('POST', '/v1/forums', { name: 'Werkstatt' })).json();
  const site: Website = {
    ...doc,
    pages: [
      {
        ...doc.pages[0]!,
        blocks: [
          {
            kind: 'hero',
            id: 'social',
            visible: true,
            title: 'Atelier',
            social: {
              variant: 'club',
              start: 'club',
              board: 'board:' + forum.id,
              highlights: ['collection:' + good, 'collection:' + bad],
              tabs: [{ key: 'gallery' }, { key: 'club', level: 2 }, { key: 'feed' }],
              crops: [post, hidden].map((p) => ({ post: 'post:' + p.id, x: 35, y: 60 })),
              hiddenPosts: ['old'],
            },
          },
        ],
      },
    ],
  };
  const response = await publish(site, await get());
  expect(response.statusCode, response.body).toBe(200);
  const website = (await guest()).website;
  const profile = website.site.pages[0].blocks[0].social;
  expect(profile).toMatchObject({
    start: 'gallery',
    highlights: ['collection:' + good],
    tabs: [{ key: 'gallery' }, { key: 'feed' }],
    crops: [{ post: 'post:' + post.id, x: 35, y: 60 }],
  });
  expect(profile).not.toHaveProperty('hiddenPosts');
  expect(profile).not.toHaveProperty('board');
  expect(JSON.stringify(website)).not.toContain(hidden.id);
  expect(JSON.stringify(website)).not.toContain(bad);
  expect(website.targets).not.toContainEqual(expect.objectContaining({ key: 'post:' + post.id }));
  expect((await get()).live).toEqual(site);
  const linked: Website = { ...site, nav: [{ id: 'sponsor', label: 'Beitrag', target: 'post:' + post.id }] };
  expect((await publish(linked, await get())).statusCode).toBe(200);
  expect((await guest()).website.targets).toContainEqual(
    expect.objectContaining({ key: 'post:' + post.id, sponsor_name: 'Atelier AG' }),
  );
});

it('misst die Einrichtung, die Aktivierung und den Rückbau ohne den Entwurf öffentlich zu machen', async () => {
  const { request, c, get, publish, guest } = await setup('profilwerte');
  const path = '/v1/creators/me/website/social-events';
  expect((await request('POST', path, { step: 'open' })).statusCode).toBe(204);
  expect((await h.browser().request('POST', path, { step: 'open' })).statusCode).toBe(401);
  const site: Website = {
    ...doc,
    pages: [
      {
        ...doc.pages[0]!,
        blocks: [
          {
            id: 'intro',
            kind: 'hero',
            title: 'Musik',
            visible: true,
            social: { variant: 'feed', start: 'feed', tabs: [{ key: 'feed' }], highlights: [] },
          },
        ],
      },
    ],
  };
  expect((await publish(site, await get())).statusCode).toBe(200);
  expect((await publish(site, await get())).statusCode).toBe(200);
  expect((await publish(null, await get())).statusCode).toBe(200);
  expect((await guest()).website).toBeUndefined();
  const rows = await h.db.analytics_daily.findMany({
    where: { creator_id: c.id, metric: 'social_setup' },
    orderBy: { dimension: 'asc' },
  });
  expect(rows.map((r) => [r.dimension, Number(r.value)])).toEqual([
    ['activated', 1],
    ['open', 1],
    ['restored', 1],
  ]);
});

it('begrenzt nur die erste Aktivierung im Pilot und lässt Entwurf, Bearbeitung und Rückkehr zu', async () => {
  const { request, get, publish, guest } = await setup('fotopilot');
  const env = h.app.ctx.env;
  const previous = env.SOCIAL_CREATOR_HANDLES;
  try {
    env.SOCIAL_CREATOR_HANDLES = 'fremd';
    const site: Website = {
      ...doc,
      pages: [
        {
          ...doc.pages[0]!,
          blocks: [
            {
              id: 'intro',
              kind: 'hero',
              title: 'Galerie',
              visible: true,
              social: { variant: 'gallery', start: 'gallery', tabs: [{ key: 'gallery' }], highlights: [] },
            },
          ],
        },
      ],
    };
    expect((await request('PATCH', path, { revision: 0, action: 'save', site })).statusCode).toBe(200);
    expect((await publish(site, await get())).statusCode).toBe(422);
    expect((await get()).draft).toEqual(site);
    expect((await guest()).website).toBeUndefined();
    env.SOCIAL_CREATOR_HANDLES = 'anderer, fotopilot';
    expect((await publish(site, await get())).statusCode).toBe(200);
    env.SOCIAL_CREATOR_HANDLES = 'anderer';
    expect((await publish({ ...site, brand: 'Kunst' }, await get())).statusCode).toBe(200);
    expect((await guest()).website.site.brand).toBe('Kunst');
    expect((await publish(null, await get())).statusCode).toBe(200);
    expect((await guest()).website).toBeUndefined();
  } finally {
    env.SOCIAL_CREATOR_HANDLES = previous;
  }
});
