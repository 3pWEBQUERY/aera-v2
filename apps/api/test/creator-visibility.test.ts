import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
const read = async (c: Creator, path: string, who: Pick<Client, 'request'> = h.browser()) => {
  const result = await who.request('GET', `/v1/creators/${c.handle}/${path}`);
  expect(result.statusCode, result.body).toBe(200);
  return result.json();
};
const add = (c: Creator, slug: string, hidden: boolean, date: Date, pinned = false) =>
  h.db.posts.create({
    data: {
      creator_id: c.id,
      title: `Hallo ${slug}`,
      slug,
      type: 'text',
      status: 'published',
      published_at: date,
      pinned_at: pinned ? date : null,
      locked_visibility: 'hidden',
      post_access_rules: { create: { kind: hidden ? 'follower' : 'public' } },
    },
  });
const slugs = (page: { items: { slug: string }[] }) => page.items.map(({ slug }) => slug);

it('zählt nur sichtbare Treffer, auch bei mehreren Seiten verborgener Beiträge und Pins', async () => {
  const date = new Date('2026-01-01T12:00:00Z');
  const c = await creator(h, 'public', { published_at: date });
  const later = new Date(date.getTime() + 1000);
  for (let i = 0; i < 15; i++) await add(c, `geheim-${i}`, true, later);
  expect(await read(c, 'posts?limit=6')).toMatchObject({ items: [{ slug: 'hallo' }], next_cursor: null });
  await add(c, 'offen', false, date);
  await add(c, 'pin', false, later, true);
  await add(c, 'unsichtbar', true, later, true);
  const newest = await read(c, 'posts?limit=1');
  expect(slugs(newest)).toEqual(['pin', 'offen']);
  const oldest = await read(c, `posts?limit=1&sort=oldest&cursor=${newest.next_cursor}`);
  expect(slugs(oldest)).toEqual(['pin', 'hallo']);
  const popular = await read(c, 'posts?limit=1&sort=popular');
  expect(slugs(popular)).toEqual(['pin', 'offen']);
  await add(c, 'nachtrag', false, later);
  for (const [sort, cursor, expected] of [
    ['newest', newest.next_cursor, 'hallo'],
    ['oldest', oldest.next_cursor, 'offen'],
    ['popular', popular.next_cursor, 'hallo'],
  ]) {
    const next = await read(c, `posts?limit=1&sort=${sort}&cursor=${cursor}`);
    expect(slugs(next)).toEqual([expected]);
    if (sort !== 'oldest') expect(next.next_cursor).toBeNull();
  }
  const search = await read(c, 'posts?query=Hallo&limit=4');
  expect(slugs(search).sort()).toEqual(['hallo', 'nachtrag', 'offen', 'pin']);
  expect(search.next_cursor).toBeNull();
  expect(await read(c, 'posts?query=geheim&limit=2')).toEqual({ items: [], next_cursor: null });
  const follower = await read(c, 'posts?preview_as=follower&limit=6', c);
  expect(follower.items).toHaveLength(8);
  expect(slugs(follower)).toContain('unsichtbar');
  expect(slugs(await read(c, 'posts?preview_as=visitor&limit=6', c))).not.toContain('unsichtbar');
});

it('liefert die Kurzfassung nur mit Leserecht und unterdrückt sie auch im Suchergebnis', async () => {
  const excerpt = 'Persönliche Notizen';
  const c = await creator(h, 'follower', { locked_visibility: 'title_only', excerpt });
  for (const query of ['', '?query=Hallo', '?archive=1', '?slug=hallo']) {
    const result = await read(c, `posts${query}`);
    expect(result.items).toMatchObject([{ title: 'Hallo', excerpt: null, has_access: false }]);
    expect(JSON.stringify(result)).not.toContain(excerpt);
  }
  const reader = await fan(h);
  await reader.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
  expect((await read(c, 'posts?slug=hallo', reader)).items).toMatchObject([{ excerpt, has_access: true }]);
});

it('findet eine sichtbare Sammlung hinter 100 leeren und über den Direktlink hinter 100 sichtbaren', async () => {
  const c = await creator(h);
  const base = { creator_id: c.id };
  const old = await h.db.collections.create({
    data: { ...base, id: '00000000-0000-4000-8000-000000000001', title: 'Anfang', slug: '0' },
  });
  const hidden = await add(c, 'geheim', true, new Date());
  await h.db.collection_posts.create({
    data: { ...base, collection_id: old.id, post_id: c.postId, position: 0 },
  });
  const recent = await h.db.collections.createManyAndReturn({
    data: Array.from({ length: 100 }, (_, i) => ({ ...base, slug: `teil-${i}`, title: `Teil ${i}` })),
  });
  for (const limit of [25, 100]) {
    expect(await read(c, `collections?limit=${limit}`)).toMatchObject({
      items: [{ slug: '0', post_ids: [c.postId] }],
      next_cursor: null,
    });
  }
  await h.db.collection_posts.createMany({
    data: recent.map((item) => ({ ...base, collection_id: item.id, post_id: hidden.id, position: 0 })),
  });
  expect(await read(c, 'collections?slug=teil-0')).toEqual({ items: [], next_cursor: null });
  expect(await read(c, 'collections?slug=teil-0&preview_as=follower', c)).toMatchObject({
    items: [{ slug: 'teil-0', post_ids: [hidden.id] }],
  });
  await h.db.collection_posts.createMany({
    data: recent.map((item) => ({ ...base, collection_id: item.id, post_id: c.postId, position: 1 })),
  });
  const first = await read(c, 'collections?limit=100');
  expect(first.items).toHaveLength(100);
  expect(slugs(first)).not.toContain('0');
  const direct = await read(c, 'collections?slug=0&limit=1');
  expect(direct).toMatchObject({ items: [{ slug: '0', post_ids: [c.postId] }], next_cursor: null });
  expect(await read(c, `collections?limit=100&cursor=${first.next_cursor}`)).toEqual(direct);
});

it('behält bei Zeitstempeln in derselben Millisekunde die genaue Leserichtung', async () => {
  const c = await creator(h);
  const second = await add(c, 'zweiter', false, new Date());
  await h.db.$executeRaw`update posts set published_at = case when id = ${second.id}::uuid
    then '2026-12-07 08:00:00.000123+00'::timestamptz else '2026-12-07 08:00:00.000987+00'::timestamptz end
    where creator_id = ${c.id}::uuid`;
  for (const sort of ['oldest', 'newest']) {
    const path = `posts?sort=${sort}&limit=1`;
    const first = await read(c, path);
    const last = await read(c, `${path}&cursor=${first.next_cursor}`);
    const sequence = [...slugs(first), ...slugs(last)];
    expect(sequence).toEqual(sort === 'newest' ? ['hallo', 'zweiter'] : ['zweiter', 'hallo']);
    expect(last.next_cursor).toBeNull();
  }
});

it('setzt eine Serie nach der zuletzt gezeigten Position fort, auch bei neuen Einträgen davor', async () => {
  const c = await creator(h);
  const base = { creator_id: c.id };
  const series = await h.db.collections.create({
    data: { ...base, title: 'Serien', slug: 'serie', kind: 'series' },
  });
  const next = await add(c, 'zweiter', false, new Date());
  const connect = (post_id: string, position: number) =>
    h.db.collection_posts.create({ data: { ...base, collection_id: series.id, post_id, position } });
  await connect(c.postId, 1);
  await connect(next.id, 2);
  const path = `posts?collection=${series.id}&limit=1`;
  const first = await read(c, path);
  expect(slugs(first)).toEqual(['hallo']);
  expect(slugs(await read(c, `${path}&cursor=${Buffer.from('1').toString('base64url')}`))).toEqual([
    'zweiter',
  ]);
  await connect((await add(c, 'vorspann', false, new Date())).id, 0);
  const second = await read(c, `${path}&cursor=${first.next_cursor}`);
  expect(slugs(second)).toEqual(['zweiter']);
  expect(second.next_cursor).toBeNull();
});
