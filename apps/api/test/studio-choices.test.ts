import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

it('grenzt Ziele vor der Seitengrenze auf eigene, veröffentlichte und geeignete Einträge ein', async () => {
  const c = await creator(h);
  const other = await creator(h);
  const get = async (filters: string) => {
    const response = await c.request('GET', '/v1/studio/choices?' + filters);
    expect(response.statusCode).toBe(200);
    return response.json();
  };
  const post = await h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title: '50%_Set',
      slug: 'set',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'purchase' } },
    },
  });
  await h.db.posts.create({
    data: { creator_id: c.id, type: 'text', title: '50%_Set', slug: 'entwurf', status: 'draft' },
  });
  const product = await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', name: '50 Euro Set', slug: 'euro', status: 'published' },
  });
  await h.db.products.createMany({
    data: [
      {
        creator_id: c.id,
        kind: 'file',
        name: '50%_Set',
        slug: 'removed',
        status: 'published',
        deleted_at: new Date(),
      },
      { creator_id: other.id, kind: 'file', name: '50%_Set', slug: 'other', status: 'published' },
    ],
  });
  const first = await get('scope=purchase&limit=1');
  const next = await get(`scope=purchase&limit=1&cursor=${first.next_cursor}`);
  expect([...first.items, ...next.items].map((item) => item.id)).toEqual(
    [product.id, post.id].sort().reverse(),
  );
  expect(next.next_cursor).toBeNull();
  expect((await get('scope=access&query=50%25_sET')).items).toEqual([
    { kind: 'post', id: post.id, title: post.title, slug: post.slug },
  ]);
  expect((await get('scope=bundle')).items).toEqual([
    { kind: 'product', id: product.id, title: product.name, prices: [] },
  ]);
  expect((await get('scope=post')).items).toHaveLength(2);
  expect((await c.request('GET', '/v1/studio/choices?scope=access&cursor=invalid')).statusCode).toBe(400);
  expect((await c.request('GET', '/v1/products?query=%25_')).json().items).toEqual([]);
});
