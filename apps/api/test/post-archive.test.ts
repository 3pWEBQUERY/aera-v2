import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { recommendedPosts } from '../src/lib/website';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
const post = (c: Creator, slug: string, data: object = {}) =>
  h.db.posts.create({
    data: {
      creator_id: c.id,
      slug,
      title: slug,
      type: 'text',
      status: 'published',
      published_at: new Date('2026-01-02T14:00:00Z'),
      post_access_rules: { create: { kind: 'public' } },
      ...data,
    },
  });
const read = async (c: Creator, query: string, client = h.browser()) => {
  const result = await client.request('GET', `/v1/creators/${c.handle}/posts?${query}`);
  expect(result.statusCode).toBe(200);
  return result.json();
};
const slugs = (items: { slug: string }[]) => items.map((item) => item.slug);

it('zählt nur sichtbare Beiträge und sortiert vor der Seitenauswahl, auch über den Jahreswechsel', async () => {
  const c = await creator(h, 'public', { published_at: new Date('2025-12-31T23:30:00Z') });
  await h.db.users.update({ where: { id: c.user.id }, data: { time_zone: 'Europe/Zurich' } });
  const photo = await post(c, 'advent', { type: 'image', published_at: new Date('2025-12-22T12:00:00Z') });
  await post(c, 'neu', { pinned_at: new Date() });
  await post(c, 'entwurf', { status: 'draft', published_at: null });
  const hidden = await post(c, 'verborgen', {
    type: 'file',
    locked_visibility: 'hidden',
    post_access_rules: { create: { kind: 'follower' } },
  });
  for (const post_id of [photo.id, hidden.id])
    await h.db.reactions.create({ data: { creator_id: c.id, user_id: c.user.id, post_id, emoji: '❤️' } });
  for (const [post_id, status] of [
    [c.postId, 'visible'],
    [photo.id, 'hidden'],
    [photo.id, 'hidden'],
  ] as const)
    await h.db.comments.create({
      data: { user_id: c.user.id, creator_id: c.id, post_id, status, body: 'Kommentar' },
    });
  const page = await read(c, 'archive=1&limit=1');
  expect(page).toMatchObject({
    total: 3,
    time_zone: 'Europe/Zurich',
    items: [{ slug: 'neu' }],
    facets: { total: 3, types: { text: 2, image: 1 }, years: { 2025: 1, 2026: 2 }, access: { public: 3 } },
  });
  expect(page.facets.types).not.toHaveProperty('file');
  expect(slugs(page.popular)).toEqual(['advent', 'hallo', 'neu']);
  expect(slugs((await read(c, 'archive=1&cursor=' + page.next_cursor)).items)).toEqual(['hallo', 'advent']);
  expect(slugs((await read(c, 'archive=1&sort=comments')).items)).toEqual(['hallo', 'advent', 'neu']);
  expect(slugs((await read(c, 'archive=1&sort=popular')).items)).toEqual(slugs(page.popular));
  expect(slugs((await read(c, 'archive=1&sort=oldest')).items)).toEqual(['advent', 'hallo', 'neu']);
  const search = await read(c, 'archive=1&query=adv&types=image,text&access=public&year=2025');
  expect(slugs(search.items)).toEqual(['advent']);
  expect(slugs(search.popular)).toEqual(slugs(page.popular));
  expect(await read(c, 'archive=1&query=verborgen')).toMatchObject({
    total: 0,
    facets: { total: 0 },
    items: [],
    next_cursor: null,
  });
  for (const query of [
    'archive=1&cursor=abc',
    'archive=1&types=invalid',
    'archive=1&year=x',
    'recommendations=1',
  ]) {
    const response = await h.browser().request('GET', `/v1/creators/${c.handle}/posts?${query}`);
    expect(response.statusCode).toBe(400);
  }
});

it('wertet Mitgliedsstufen, Leserechte und den Wiedergabestand der jeweiligen Person aus', async () => {
  const c = await creator(h, 'public', { type: 'audio' });
  const lea = await fan(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'memberships', enabled: true } });
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, rank: 1, name: 'Stufe', status: 'published' },
  });
  await post(c, 'club', { post_access_rules: { create: { kind: 'tier', tier_id: tier.id } } });
  const preview = 'archive=1&access=' + tier.id + '&preview_as=';
  expect((await read(c, preview + 'visitor', c)).facets.access[tier.id]).toBe(1);
  expect((await read(c, preview + 'visitor&accessible=1', c)).total).toBe(0);
  const joined = await read(c, preview + 'tier&accessible=1&tier_id=' + tier.id, c);
  expect(slugs(joined.items)).toEqual(['club']);
  const media = await h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'audio',
      purpose: 'content',
      status: 'ready',
      storage_key: randomUUID(),
      file_name: 'a.mp3',
      mime_type: 'audio/mpeg',
      size_bytes: 1,
      duration_ms: 60_000,
    },
  });
  await h.db.post_media.create({
    data: { creator_id: c.id, post_id: c.postId, media_id: media.id, position: 0 },
  });
  const progress = await h.db.content_progress.create({
    data: { user_id: lea.user.id, media_id: media.id, position_ms: 7000 },
  });
  expect((await read(c, 'archive=1&status=progress', lea)).total).toBe(1);
  expect((await read(c, 'archive=1&status=progress')).total).toBe(0);
  expect((await read(c, 'archive=1&status=unplayed')).total).toBe(1);
  await h.db.content_progress.updateMany({
    where: { user_id: progress.user_id, media_id: media.id },
    data: { position_ms: 0, completed_at: new Date() },
  });
  expect((await read(c, 'archive=1&status=played', lea)).total).toBe(1);
  expect((await read(c, 'archive=1&status=progress', lea)).total).toBe(0);
});

it('liefert Empfehlungen nur auf Wunsch für sichtbare Beiträge und schützt gesperrte Auszüge', async () => {
  const c = await creator(h);
  const slug = 'slug=hallo&recommendations=1';
  expect((await read(c, slug)).recommendations).toEqual({ similar: [], popular: [] });
  const follower = { post_access_rules: { create: { kind: 'follower' } } };
  await post(c, 'gesperrt', { ...follower, excerpt: 'Nur für Follower', locked_visibility: 'title_only' });
  await post(c, 'verborgen', { ...follower, locked_visibility: 'hidden' });
  await post(c, 'lesbar', { excerpt: 'Für alle' });
  expect(await read(c, 'slug=hallo')).not.toHaveProperty('recommendations');
  const { recommendations } = await read(c, slug);
  for (const cards of [recommendations.similar, recommendations.popular]) {
    expect(cards).toHaveLength(2);
    expect(cards).toContainEqual(expect.objectContaining({ title: 'lesbar', excerpt: 'Für alle' }));
    expect(cards).toContainEqual(expect.objectContaining({ title: 'gesperrt', locked: true }));
    expect(JSON.stringify(cards)).not.toContain('Nur für Follower');
  }
  expect(await read(c, 'slug=verborgen&recommendations=1')).toEqual({ items: [], next_cursor: null });
});

it('zeigt bei Kaufbeiträgen nur das Milchglas-Cover und respektiert die Sichtbarkeit', async () => {
  const c = await creator(h);
  const creator_id = c.id;
  const profile = await h.db.creators.findUniqueOrThrow({ where: { id: creator_id } });
  const track = await post(c, 'studio', {
    type: 'audio',
    excerpt: 'Nur mit Zugriff',
    locked_visibility: 'blurred',
    post_access_rules: { create: { kind: 'purchase' } },
  });
  const asset = (kind: 'audio' | 'image') =>
    h.db.media_assets.create({
      data: {
        creator_id,
        uploaded_by: c.user.id,
        kind,
        purpose: 'content',
        status: 'ready',
        storage_key: randomUUID(),
        file_name: kind,
        mime_type: kind === 'image' ? 'image/png' : 'audio/mpeg',
        size_bytes: 100,
      },
    });
  const audio = await asset('audio');
  const cover = await asset('image');
  await h.db.post_media.create({
    data: { creator_id, post_id: track.id, media_id: audio.id, cover_media_id: cover.id, position: 0 },
  });
  const cards = () => recommendedPosts(h.db, profile, { kind: 'visitor' }, { creator_id }, c.postId);
  const results = await cards();
  for (const list of [results.popular, results.similar]) {
    expect(list).toMatchObject([{ title: 'studio', locked: true, blurredImg: cover.id }]);
    for (const key of ['img', 'excerpt', 'likes', 'comments'] as const) expect(list[0]![key]).toBeUndefined();
  }
  await h.db.posts.update({ where: { id: track.id }, data: { locked_visibility: 'title_only' } });
  const titleOnly = (await cards()).popular;
  expect(titleOnly).toMatchObject([{ title: 'studio', locked: true }]);
  expect(JSON.stringify(titleOnly)).not.toContain(cover.id);
  await h.db.posts.update({ where: { id: track.id }, data: { locked_visibility: 'hidden' } });
  expect(await cards()).toEqual({ similar: [], popular: [] });
});
