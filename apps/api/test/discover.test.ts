import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
let day = 0;
const post = (c: Creator, title: string, kind: string, data: object = {}) =>
  h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title,
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(Date.UTC(2027, 0, ++day)),
      post_access_rules: { create: { kind } },
      ...data,
    },
  });
const get = async (who: Pick<Client, 'request'>, path: string) => {
  const response = await who.request('GET', `/v1${path}`);
  expect(response.statusCode).toBe(200);
  return response.json();
};
const handles = async (who: Pick<Client, 'request'>, query = '') =>
  (await get(who, `/creators?limit=100${query}`)).items.map((c: { handle: string }) => c.handle);
const follow = (who: Client, c: Creator) =>
  who.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
const feed = async (who: Client) =>
  (await get(who, '/feed')).items.map((i: { post: { title: string } }) => i.post.title);

it('mischt für neue Konten nur öffentliche Beiträge verschiedener, sichtbarer Creator', async () => {
  const viewer = await creator(h);
  expect((await get(viewer, '/feed?discover=true')).items).toEqual([]);
  const [a, b, restricted, hidden, rejected, disabled, blocked, banned] = await Promise.all([
    creator(h),
    creator(h),
    creator(h, 'follower'),
    creator(h),
    creator(h),
    creator(h),
    creator(h),
    creator(h),
  ]);
  await post(a, 'Älter', 'public', { published_at: new Date(0) });
  await post(restricted, 'Zu kaufen', 'purchase', { published_at: new Date() });
  const future = new Date(Date.now() + 86400000);
  await post(restricted, 'Später', 'public', { published_at: future });
  await post(restricted, 'Frühzugang', 'public', {
    published_at: new Date(),
    post_access_rules: { create: { kind: 'public', available_from: future } },
  });
  await h.db.creators.update({ where: { id: hidden.id }, data: { status: 'suspended' } });
  await h.db.creators.update({ where: { id: rejected.id }, data: { review_status: 'rejected' } });
  await h.db.creator_features.updateMany({ where: { creator_id: disabled.id }, data: { enabled: false } });
  await h.db.conversations.create({
    data: { creator_id: blocked.id, user_id: viewer.user.id, blocked_at: new Date() },
  });
  await h.db.community_bans.create({
    data: {
      creator_id: banned.id,
      user_id: viewer.user.id,
      created_by: banned.user.id,
      kind: 'ban',
      reason: 'Test',
    },
  });

  expect(await feed(viewer)).toEqual([]);
  const { items, next_cursor } = await get(viewer, '/feed?discover=true');
  expect(next_cursor).toBeNull();
  expect(items.map((i: { post: { id: string } }) => i.post.id).sort()).toEqual([a.postId, b.postId].sort());
  expect(items).toMatchObject([{ post: { has_access: true } }, { post: { has_access: true } }]);
  expect((await get(viewer, '/feed?discover=true&limit=1')).items).toHaveLength(1);

  await follow(viewer, a);
  expect((await get(viewer, '/feed?discover=true')).items).toMatchObject([
    { creator: { id: a.id }, post: { id: a.postId } },
    { creator: { id: a.id }, post: { title: 'Älter' } },
  ]);
  await h.db.creator_features.updateMany({ where: { creator_id: a.id }, data: { enabled: false } });
  expect((await get(viewer, '/feed?discover=true')).items).toEqual([]);
});

it('zeigt auch ohne Konto nur Seiten, die online sind', async () => {
  const [c, draft, blocked, rejected] = [
    await creator(h),
    await creator(h),
    await creator(h),
    await creator(h),
  ];
  await h.db.creators.update({ where: { id: draft.id }, data: { status: 'draft' } });
  await h.db.creators.update({ where: { id: blocked.id }, data: { status: 'suspended' } });
  await h.db.creators.update({ where: { id: rejected.id }, data: { review_status: 'rejected' } });
  const shown = await handles(h.browser());
  expect(shown).toContain(c.handle);
  for (const hidden of [draft, blocked, rejected]) expect(shown).not.toContain(hidden.handle);
});

it('sucht nach Name, Adresse und Beschreibung und filtert nach Tätigkeit', async () => {
  const [music, art] = [await creator(h), await creator(h)];
  await h.db.creators.update({
    where: { id: music.id },
    data: { name: 'Nils 100% Bass', bio: 'Synthesizer aus Bern', creator_types: ['music'] },
  });
  await h.db.creators.update({ where: { id: art.id }, data: { name: 'Ada', creator_types: ['art'] } });
  const guest = h.browser();
  expect(await handles(guest, '&query=nils')).toEqual([music.handle]);
  expect(await handles(guest, '&query=synthesizer')).toEqual([music.handle]);
  expect(await handles(guest, `&query=${art.handle}`)).toEqual([art.handle]);
  // Platzhalter der Datenbank gelten als gewöhnliche Zeichen.
  expect(await handles(guest, '&query=100%25')).toEqual([music.handle]);
  expect(await handles(guest, '&types=art,photography')).toEqual([art.handle]);
  expect((await get(guest, '/creators')).types).toEqual(['art', 'music']);
  expect(code(await guest.request('GET', '/v1/creators?types=falsch'))[0]).toBe(400);
  expect(code(await guest.request('GET', '/v1/creators?cursor=falsch'))).toEqual([400, 'bad_request']);
});

it('findet die Suchtexte aus dem Studio und verlinkt nur eine aktive Hauptdomain', async () => {
  const c = await creator(h);
  const guest = h.browser();
  await h.db.pages.create({
    data: {
      creator_id: c.id,
      kind: 'home',
      seo_title: 'Geigenbau',
      seo_description: 'Restaurierung von Bratschen',
    },
  });
  const domain = await h.db.custom_domains.create({
    data: {
      creator_id: c.id,
      hostname: 'atelier.example.org',
      verification_token: randomUUID(),
    },
  });
  const first = async () => (await get(guest, '/creators?query=geigenbau')).items[0];
  expect((await first()).url).toContain(c.handle + '.');
  expect(await handles(guest, '&query=bratschen')).toEqual([c.handle]);
  await h.db.custom_domains.update({
    where: { id: domain.id },
    data: { status: 'active', is_primary: true, activated_at: new Date() },
  });
  expect(new URL((await first()).url).hostname).toBe(domain.hostname);
  await h.db.creators.update({ where: { id: c.id }, data: { status: 'draft' } });
  expect(await first()).toBeUndefined();
});

it('blättert ohne Lücken und schlägt nur Unbekannte vor', async () => {
  const lea = await fan(h);
  const [first, second] = [await creator(h), await creator(h)];
  const all = await handles(lea);
  const paged: string[] = [];
  let cursor = '';
  do {
    const page = await get(lea, `/creators?limit=2${cursor && `&cursor=${cursor}`}`);
    paged.push(...page.items.map((c: { handle: string }) => c.handle));
    cursor = page.next_cursor ?? '';
  } while (cursor);
  expect(paged).toEqual(all);
  await follow(lea, first);
  const suggested = await handles(lea, '&suggested=true');
  expect(suggested).toContain(second.handle);
  expect(suggested).not.toContain(first.handle);
  expect(await handles(first, '&suggested=true')).not.toContain(first.handle);
  const item = (await get(lea, `/creators?query=${first.handle}`)).items[0];
  expect(item).toMatchObject({ following: true, membership_tier_id: null });
});

it('führt neue Beiträge zusammen, Gesperrtes nur als Vorschau', async () => {
  const [c, other, stranger] = [await creator(h), await creator(h), await creator(h)];
  const lea = await fan(h);
  expect(await feed(lea)).toEqual([]);
  await follow(lea, c);
  await follow(lea, other);
  await post(c, 'Für Follower', 'follower');
  await post(other, 'Für alle', 'public');
  await post(stranger, 'Fremd', 'public');
  const paid = await post(c, 'Zu kaufen', 'purchase');
  await post(c, 'Verborgen', 'purchase', { locked_visibility: 'hidden' });
  // Ohne Auszahlung ist nichts zu kaufen, der Beitrag wäre eine Sackgasse.
  expect(await feed(lea)).toEqual(['Für alle', 'Für Follower', 'Hallo', 'Hallo']);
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
  expect((await feed(lea))[0]).toBe('Zu kaufen');
  const { items, next_cursor } = await get(lea, '/feed?limit=1');
  expect(items[0]).toMatchObject({
    creator: { handle: c.handle },
    post: { id: paid.id, has_access: false, blocks: [] },
  });
  expect((await get(lea, `/feed?limit=1&cursor=${next_cursor}`)).items[0].post.title).toBe('Für alle');
  expect(code(await h.browser().request('GET', '/v1/feed'))[0]).toBe(401);
});

it('lässt nach der Registrierung auf einer Seite folgen, erst mit dem Link', async () => {
  const c = await creator(h);
  const page = h.browser();
  const ask = (body: object, origin?: string) =>
    page.request(
      'POST',
      '/v1/auth/email-link',
      { email: 'neu@example.com', ...body },
      origin ? { origin } : {},
    );
  const wish = { follow: { handle: c.handle, email_opt_in: true } };
  // Die Seite eines Creators liegt unter der eigenen Domain, eine fremde darf nichts auslösen.
  expect((await ask(wish, `https://${c.handle}.aera.example`)).statusCode).toBe(202);
  expect(code(await ask(wish, 'https://fremd.example'))[0]).toBe(403);
  expect(h.emails.at(-1)!.follow).toEqual({ creator_id: c.id, email_opt_in: true });
  expect(code(await ask({ follow: { handle: 'gibtsnicht', email_opt_in: false } }))[0]).toBe(404);
  expect(await h.db.follows.count({ where: { creator_id: c.id } })).toBe(0);

  const redeem = async (email: string, follow_email_opt_in: boolean) => {
    const token = await h.createLink(email, { follow_creator_id: c.id, follow_email_opt_in });
    const response = await h.browser().request('POST', '/v1/auth/email-link/verify', { token });
    expect(response.statusCode).toBe(200);
    return h.db.follows.findFirst({ where: { creator_id: c.id, user_id: response.json().id } });
  };
  expect((await redeem('neu@example.com', true))?.email_opt_in_at).not.toBeNull();
  // Ohne Haken bleibt eine frühere Zustimmung bestehen.
  expect((await redeem('neu@example.com', false))?.email_opt_in_at).not.toBeNull();
  expect((await redeem('leise@example.com', false))?.email_opt_in_at).toBeNull();
  // Der eigenen Seite folgt niemand.
  expect(await redeem(c.user.email, true)).toBeNull();
});

it('trennt neue von beliebten Creatorn und berücksichtigt nur aktive Follows der letzten 30 Tage', async () => {
  const [a, b, old, left, known, hidden, newest] = await Promise.all([
    creator(h),
    creator(h),
    creator(h),
    creator(h),
    creator(h),
    creator(h),
    creator(h),
  ]);
  const [viewer, first, second, third] = await Promise.all([fan(h), fan(h), fan(h), fan(h)]);
  await follow(viewer, known);
  for (const c of [a, b, old, left, hidden]) await follow(first, c);
  await follow(second, a);
  await follow(third, a);
  await follow(second, b);
  await h.db.creators.update({ where: { id: hidden.id }, data: { review_status: 'rejected' } });
  await h.db.follows.updateMany({
    where: { creator_id: old.id },
    data: { created_at: new Date(Date.now() - 31 * 86400000) },
  });
  await h.db.follows.updateMany({ where: { creator_id: left.id }, data: { unfollowed_at: new Date() } });
  await h.db.creators.update({ where: { id: newest.id }, data: { published_at: new Date('2030-01-01') } });
  const result = await get(viewer, '/feed/creators');
  const ids = (rows: { id: string }[]) => rows.map((c) => c.id);
  expect(ids(result.popular).slice(0, 2)).toEqual([a.id, b.id]);
  expect(ids(result.newest)[0]).toBe(newest.id);
  for (const c of [old, left, known, hidden]) expect(ids(result.popular)).not.toContain(c.id);
  for (const id of [known.id, hidden.id, ...ids(result.popular)])
    expect(ids(result.newest)).not.toContain(id);
});

it('behält Käufe in der Bibliothek und beendet den Feed erst nach Follow und Mitgliedschaft', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  const product = await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', slug: 'album', name: 'Album', status: 'published' },
  });
  const grant = (resource_type: string, resource_id: string) =>
    h.db.entitlements.create({
      data: {
        creator_id: c.id,
        user_id: lea.user.id,
        resource_type,
        resource_id,
        source_id: randomUUID(),
        source_type: 'order',
      },
    });
  await follow(lea, c);
  await grant('product', product.id);
  expect(await feed(lea)).toEqual(['Hallo']);
  expect((await lea.request('DELETE', `/v1/creators/${c.handle}/follow`)).statusCode).toBe(204);
  expect(await feed(lea)).toEqual([]);
  expect((await get(lea, '/library?kind=product')).items).toMatchObject([{ title: 'Album' }]);
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, name: 'Club', rank: 1, status: 'published' },
  });
  const membership = await grant('tier', tier.id);
  expect(await feed(lea)).toEqual(['Hallo']);
  await h.db.entitlements.update({ where: { id: membership.id }, data: { ends_at: new Date() } });
  expect(await feed(lea)).toEqual([]);
  expect((await get(lea, '/library?kind=product')).items).toMatchObject([{ title: 'Album' }]);
});
