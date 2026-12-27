import { randomUUID } from 'node:crypto';
import { accountFiles, anonymizeAccount } from '@aera/db/deletion';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
let day = 0;
const post = (
  c: Creator,
  title: string,
  kind: 'public' | 'follower' | 'tier' | 'purchase',
  data: object = {},
) =>
  h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title,
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(Date.UTC(2027, 0, ++day)),
      ...(kind !== 'tier' && { post_access_rules: { create: { kind } } }),
      ...data,
    },
  });
const grant = (c: Creator, who: Client, resource_type: string, resource_id: string, data: object = {}) =>
  h.db.entitlements.create({
    data: {
      user_id: who.user.id,
      creator_id: c.id,
      resource_type,
      resource_id,
      source_type: 'order',
      source_id: randomUUID(),
      starts_at: new Date(Date.UTC(2026, 11, 1)),
      ...data,
    },
  });
async function audio(c: Creator, postId: string) {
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
    data: { creator_id: c.id, post_id: postId, media_id: media.id, position: 0, is_locked: true },
  });
  return media.id;
}
const follow = (who: Client, c: Creator) =>
  who.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
const get = async (who: Client, path: string) => {
  const response = await who.request('GET', path);
  expect(response.statusCode).toBe(200);
  return response.json();
};
const titles = async (who: Client, query = '') =>
  (await get(who, `/v1/library${query}`)).items.map((i: { title: string }) => i.title);

it('zeigt nur, was man öffnen darf, und nichts von fremden Creatorn', async () => {
  const [c, other] = [await creator(h), await creator(h)];
  const lea = await fan(h);
  expect(await titles(lea)).toEqual([]);
  await post(c, 'Für Follower', 'follower');
  await post(c, 'Für Käufer', 'purchase');
  await post(other, 'Fremd', 'public');
  await follow(lea, c);
  expect(await titles(lea)).toEqual(['Für Follower', 'Hallo']);
  expect((await get(lea, '/v1/library')).items[0]).toMatchObject({ source: 'follow', progress_ms: null });
  // Die eigene Seite gehört nicht in die Bibliothek.
  expect(await titles(c)).toEqual([]);
  await lea.request('DELETE', `/v1/creators/${c.handle}/follow`);
  expect(await titles(lea)).toEqual([]);
});

it('führt Mitgliedschaft und Käufe zusammen, auch ohne zu folgen', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, name: 'Backstage', rank: 1, status: 'published' },
  });
  await post(c, 'Für Mitglieder', 'tier', {
    post_access_rules: { create: { kind: 'tier', tiers: { connect: { id: tier.id } } } },
  });
  const bought = await post(c, 'Gekauft', 'purchase');
  const product = await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', name: 'Presets', slug: 'presets', status: 'archived' },
  });
  await grant(c, lea, 'post', bought.id);
  await grant(c, lea, 'product', product.id, { starts_at: new Date(Date.UTC(2026, 11, 2)) });
  // Hier steht auch, was für alle frei ist: Bei diesem Creator hat die Person etwas gekauft.
  expect(await titles(lea)).toEqual(['Hallo', 'Presets', 'Gekauft']);
  expect(await titles(lea, '?kind=product')).toEqual(['Presets']);

  const membership = await grant(c, lea, 'tier', tier.id, { source_type: 'subscription' });
  const pass = await get(lea, '/v1/me/fan-pass');
  expect(pass.memberships).toMatchObject([{ title: 'Backstage' }]);
  expect(pass.library).toMatchObject([{ title: 'Presets', url: '/bibliothek/produkt/' + product.id }]);
  const { items } = await get(lea, '/v1/library?kind=post');
  expect(items.map((i: { title: string; source: string }) => [i.title, i.source])).toEqual([
    ['Für Mitglieder', 'subscription'],
    ['Hallo', 'follow'],
    ['Gekauft', 'order'],
  ]);
  expect((await get(lea, '/v1/library/creators')).items).toMatchObject([
    { handle: c.handle, following: false, membership: 'Backstage', online: true },
  ]);
  await h.db.entitlements.update({
    where: { id: membership.id },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  expect(await titles(lea)).not.toContain('Für Mitglieder');
  expect((await get(lea, '/v1/me/fan-pass')).memberships).toEqual([]);
});

it('hält Gekauftes nach dem Archivieren offen und zeigt es sonst niemandem', async () => {
  const c = await creator(h);
  const [lea, tim] = [await fan(h), await fan(h, 'Tim')];
  const bought = await post(c, 'Alt', 'purchase');
  await grant(c, lea, 'post', bought.id);
  await h.db.posts.update({ where: { id: bought.id }, data: { status: 'archived' } });
  await follow(tim, c);
  expect(await titles(lea)).toContain('Alt');
  expect(await titles(tim)).not.toContain('Alt');
  const open = (who: Client) => get(who, `/v1/creators/${c.handle}/posts?slug=${bought.slug}`);
  expect((await open(lea)).items).toMatchObject([{ title: 'Alt', has_access: true }]);
  expect((await open(tim)).items).toEqual([]);
  expect((await get(lea, `/v1/creators/${c.handle}/posts`)).items).toHaveLength(1);
  await get(lea, `/v1/posts/${bought.id}/comments`);
});

it('blättert, filtert nach Creator und sucht im Titel', async () => {
  const [c, other] = [await creator(h), await creator(h)];
  const lea = await fan(h);
  await follow(lea, c);
  await follow(lea, other);
  for (const title of ['Eins', 'Zwei 100%', 'Drei']) await post(c, title, 'public');
  const mine = `creator_id=${c.id}`;
  const first = await get(lea, `/v1/library?${mine}&limit=2`);
  expect(first.items.map((i: { title: string }) => i.title)).toEqual(['Drei', 'Zwei 100%']);
  expect(await titles(lea, `?${mine}&limit=2&cursor=${first.next_cursor}`)).toHaveLength(2);
  expect(await titles(lea, `?query=${encodeURIComponent('0%')}`)).toEqual(['Zwei 100%']);
  expect((await lea.request('GET', '/v1/library?cursor=falsch')).statusCode).toBe(400);
  expect((await get(lea, '/v1/library/creators')).items).toHaveLength(2);
});

it('merkt sich die Stelle im Audio und vergisst sie am Ende', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  const { id, slug } = await post(c, 'Folge 1', 'follower');
  const url = `/v1/library/progress/${await audio(c, id)}`;
  const save = (body: object) => lea.request('PUT', url, body);
  expect((await save({ position_ms: 1000 })).statusCode).toBe(404);
  await follow(lea, c);
  expect((await save({ position_ms: 20_000 })).statusCode).toBe(204);
  const [item] = (await get(lea, '/v1/library?state=in_progress')).items;
  expect(item).toMatchObject({ title: 'Folge 1', progress_ms: 20_000, duration_ms: 60_000 });
  const heard = async () =>
    (await get(lea, `/v1/creators/${c.handle}/posts?slug=${slug}`)).items[0].media[0].progress_ms;
  expect(await heard()).toBe(20_000);
  await save({ position_ms: 90_000_000 });
  expect(await heard()).toBe(60_000);
  await save({ position_ms: 60_000, completed: true });
  expect(await heard()).toBe(0);
  expect(await titles(lea, '?state=in_progress')).toEqual([]);
  expect(await titles(lea)).toContain('Folge 1');
});

it('behält Gekauftes, wenn der Creator sein Konto löscht', async () => {
  const c = await creator(h);
  const [lea, tom] = [await fan(h), await fan(h)];
  const bought = await post(c, 'Gekauft', 'purchase');
  const media = await audio(c, bought.id);
  const other = await post(c, 'Nie verkauft', 'purchase');
  await audio(c, other.id);
  const product = await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', name: 'Presets', slug: 'presets', status: 'published' },
  });
  await grant(c, lea, 'post', bought.id);
  await grant(c, lea, 'product', product.id, { starts_at: new Date(Date.UTC(2026, 11, 2)) });
  await follow(tom, c);
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });

  expect(await accountFiles(h.db, c.user.id)).toHaveLength(1);
  await h.db.$transaction((tx) => anonymizeAccount(tx, c.user.id));
  expect(await titles(lea)).toEqual(['Presets', 'Gekauft']);
  const { creator: gone, slug } = (await get(lea, '/v1/library?kind=post')).items[0];
  expect(gone.name).toBe('Gelöschte Seite');
  const url = `/v1/creators/${gone.handle}/posts`;
  expect((await get(lea, `${url}?slug=${slug}`)).items).toMatchObject([
    { title: 'Gekauft', has_access: true },
  ]);
  expect((await get(lea, url)).items).toEqual([]);
  expect((await lea.request('GET', `/v1/creators/${gone.handle}`)).statusCode).toBe(200);
  expect((await lea.request('POST', `/v1/media/${media}/link`)).statusCode).toBe(200);
  // Alle anderen finden nichts mehr.
  expect(await titles(tom)).toEqual([]);
  expect((await get(tom, '/v1/library/creators')).items).toEqual([]);
  expect((await tom.request('GET', `${url}?slug=${slug}`)).statusCode).toBe(404);
  expect((await tom.request('POST', `/v1/media/${media}/link`)).statusCode).toBe(404);
});

it('merkt Beiträge auf der Leseliste, solange man sie öffnen darf', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  const [free, members, draft] = [
    await post(c, 'Frei', 'public'),
    await post(c, 'Nur Follower', 'follower'),
    await post(c, 'Entwurf', 'public', { status: 'draft' }),
  ];
  const put = (who: Client, id: string) => who.request('PUT', `/v1/library/reading-list/${id}`);
  const list = async (query = '') =>
    (await get(lea, `/v1/library/reading-list${query}`)).items.map((i: { title: string }) => i.title);
  // Merken geht ohne zu folgen, aber nur, was man lesen darf. Der eigene Entwurf gehört nicht dazu.
  expect((await put(lea, free.id)).statusCode).toBe(204);
  expect((await put(lea, free.id)).statusCode).toBe(204);
  expect((await put(lea, members.id)).statusCode).toBe(404);
  expect((await put(c, draft.id)).statusCode).toBe(404);
  await follow(lea, c);
  expect((await put(lea, members.id)).statusCode).toBe(204);
  expect(await list()).toEqual(['Nur Follower', 'Frei']);
  expect(await list(`?post_id=${free.id}`)).toEqual(['Frei']);
  expect((await get(lea, '/v1/library/reading-list')).items[0]).toMatchObject({
    slug: members.slug,
    creator: { handle: c.handle },
    cover: null,
  });
  await lea.request('DELETE', `/v1/creators/${c.handle}/follow`);
  expect(await list()).toEqual(['Frei']);
  expect((await lea.request('DELETE', `/v1/library/reading-list/${free.id}`)).statusCode).toBe(204);
  expect(await list()).toEqual([]);
  // Mit dem Zugang kommt auch der gemerkte Beitrag zurück.
  await follow(lea, c);
  expect(await list()).toEqual(['Nur Follower']);
});

it('begrenzt die Leseliste, weil jedes Gerät sie ganz lädt', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  await h.db.posts.createMany({
    data: Array.from({ length: 100 }, (_, i) => ({
      creator_id: c.id,
      type: 'text',
      title: `${i}`,
      slug: `teil-${i}`,
      status: 'published',
      published_at: new Date(),
    })),
  });
  const posts = await h.db.posts.findMany({ where: { creator_id: c.id, slug: { startsWith: 'teil-' } } });
  await h.db.reading_list_items.createMany({
    data: posts.map((p) => ({ user_id: lea.user.id, post_id: p.id })),
  });
  const full = await lea.request('PUT', `/v1/library/reading-list/${c.postId}`);
  expect([full.statusCode, full.json().code]).toEqual([409, 'reading_list_full']);
});
