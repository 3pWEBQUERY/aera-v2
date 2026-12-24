import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;

async function episode(
  c: Creator,
  title: string,
  access: { kind: string; tier_id?: string },
  published: string,
) {
  const media = await h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'audio',
      purpose: 'content',
      status: 'ready',
      storage_key: `audio/${randomUUID()}`,
      file_name: 'Folge.MP3',
      mime_type: 'audio/mpeg',
      size_bytes: 4321,
      duration_ms: 90_000,
    },
  });
  const post = await h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'audio',
      title,
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(published),
      post_access_rules: { create: access },
    },
  });
  await h.db.post_media.create({
    data: { creator_id: c.id, post_id: post.id, media_id: media.id, position: 0, is_locked: true },
  });
  return { post, media };
}

/** Eine Podcast-App: kein Cookie, eigener Anschluss. */
const app = (url: string, ip = '10.7.0.1', method: 'GET' | 'HEAD' = 'GET') =>
  h.app.inject({ method, url: new URL(url).pathname, headers: { 'x-forwarded-for': ip } });
const titles = (xml: string) => [...xml.matchAll(/<item><title>(.*?)<\/title>/g)].map((m) => m[1]);

it('gibt jedem Mitglied einen eigenen Feed mit dem, was es hören darf', async () => {
  const c = await creator(h);
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, name: 'Backstage', rank: 1, status: 'published' },
  });
  const free = await episode(c, 'Für Follower', { kind: 'follower' }, '2026-12-01T08:00:00Z');
  const paid = await episode(
    c,
    'Für Mitglieder & Co',
    { kind: 'tier', tier_id: tier.id },
    '2026-12-02T08:00:00Z',
  );
  const lea = await fan(h);
  await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
  const path = `/v1/library/podcasts/${c.id}`;

  // Erst der Creator entscheidet, ob Audio in fremde Apps darf.
  expect((await lea.request('GET', '/v1/library/podcasts')).json().items).toEqual([]);
  expect((await lea.request('PUT', path)).statusCode).toBe(404);
  const on = await c.request('PATCH', '/v1/creators/me', { podcast_enabled: true });
  expect(on.json().podcast_enabled).toBe(true);

  expect((await lea.request('GET', '/v1/library/podcasts')).json().items).toMatchObject([
    { creator: { handle: c.handle }, episodes: 1, url: null, last_opened_at: null },
  ]);
  const { url } = (await lea.request('PUT', path)).json();
  expect((await lea.request('PUT', path)).json().url).toBe(url);

  const feed = await app(url);
  expect(feed.statusCode).toBe(200);
  expect(feed.headers['content-type']).toBe('application/rss+xml; charset=utf-8');
  expect(titles(feed.body)).toEqual(['Für Follower']);
  expect(feed.body).toContain(
    `<enclosure url="${url}/${free.media.id}.mp3" length="4321" type="audio/mpeg"/>`,
  );
  expect((await app(`${url}/${paid.media.id}.mp3`)).statusCode).toBe(404);

  const right = await h.db.entitlements.create({
    data: {
      user_id: lea.user.id,
      creator_id: c.id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
      source_id: randomUUID(),
      starts_at: new Date(Date.UTC(2026, 10, 1)),
    },
  });
  expect(titles((await app(url)).body)).toEqual(['Für Mitglieder &amp; Co', 'Für Follower']);
  const audio = await app(`${url}/${paid.media.id}.mp3`);
  expect(audio.statusCode).toBe(302);
  expect(audio.headers.location).toContain(paid.media.storage_key);
  const head = await app(`${url}/${paid.media.id}.mp3`, '10.7.0.1', 'HEAD');
  expect(head.statusCode).toBe(200);
  expect(head.headers).toMatchObject({ 'content-length': '4321', 'content-type': 'audio/mpeg' });

  // Nach dem Ende der Mitgliedschaft bleibt nur, was frei ist.
  await h.db.entitlements.update({
    where: { id: right.id },
    data: { revoked_at: new Date(), revoke_reason: 'ended' },
  });
  expect(titles((await app(url)).body)).toEqual(['Für Follower']);
  expect((await app(`${url}/${paid.media.id}.mp3`)).statusCode).toBe(404);
  expect((await lea.request('GET', '/v1/library/podcasts')).json().items[0].last_opened_at).toBeTruthy();

  // Eine neue Adresse macht die alte wertlos.
  const next = (await lea.request('POST', `${path}/reset`)).json().url;
  expect(next).not.toBe(url);
  expect((await app(url)).statusCode).toBe(404);
  expect((await app(next)).statusCode).toBe(200);
  // Ein verändertes Geheimnis öffnet nichts.
  expect((await app(next.slice(0, -2) + (next.endsWith('AA') ? 'BB' : 'AA'))).statusCode).toBe(404);

  await c.request('PATCH', '/v1/creators/me', { podcast_enabled: false });
  expect((await app(next)).statusCode).toBe(404);
});

it('bremst einen weitergegebenen Link, ohne das Mitglied auszusperren', async () => {
  const c = await creator(h);
  await c.request('PATCH', '/v1/creators/me', { podcast_enabled: true });
  const { media } = await episode(c, 'Offen', { kind: 'follower' }, '2026-12-01T08:00:00Z');
  const lea = await fan(h);
  await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
  const { url } = (await lea.request('PUT', `/v1/library/podcasts/${c.id}`)).json();
  const file = `${url}/${media.id}.mp3`;
  for (let i = 1; i <= 20; i++) expect((await app(file, `10.8.0.${i}`)).statusCode).toBe(302);
  expect((await app(file, '10.8.0.21')).statusCode).toBe(429);
  expect((await app(file, '10.8.0.1')).statusCode).toBe(302);
});
