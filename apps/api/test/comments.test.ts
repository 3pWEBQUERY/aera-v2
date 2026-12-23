import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

let count = 0;
/** Veröffentlichte Seite mit einem Beitrag; die Regeln für den Weg dorthin prüft area.test.ts. */
async function creator(access: 'public' | 'follower' = 'public', post: object = {}) {
  const handle = `gespraech${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_step: 6,
      onboarding_completed_at: new Date(),
      themes: { create: {} },
      creator_features: { create: { feature: 'posts', enabled: true } },
    },
  });
  await h.db.passkeys.create({
    data: { user_id: client.user.id, credential_id: Buffer.from(randomUUID()), public_key: Buffer.from('x') },
  });
  await h.db.sessions.updateMany({
    where: { user_id: client.user.id },
    data: { mfa_verified_at: new Date() },
  });
  const { id: postId } = await h.db.posts.create({
    data: {
      creator_id: id,
      type: 'text',
      title: 'Hallo',
      slug: 'hallo',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: access } },
      ...post,
    },
  });
  return { ...client, id, handle, postId, comments: `/v1/posts/${postId}/comments` };
}
type Client = Awaited<ReturnType<Harness['signIn']>>;
async function fan(name: string | null = 'Lea') {
  const client = await h.signIn(`fan${++count}@example.com`);
  await h.db.users.update({ where: { id: client.user.id }, data: { display_name: name } });
  return client;
}
const write = async (who: Client, path: string, body: string, parent_id?: string) => {
  const made = await who.request('POST', path, { body, ...(parent_id && { parent_id }) });
  expect(made.statusCode).toBe(201);
  return made.json();
};
const read = async (who: Pick<Client, 'request'>, path: string) => (await who.request('GET', path)).json();
const bodies = (list: { items: { body: string }[] }) => list.items.map((c) => c.body);
const shown = async (who: Pick<Client, 'request'>, c: { handle: string }) =>
  (await read(who, `/v1/creators/${c.handle}/posts?slug=hallo`)).items[0];

describe('Kommentare', () => {
  it('ordnet Antworten unter ihren Kommentar und zählt beide', async () => {
    const c = await creator();
    const lea = await fan();
    const first = await write(lea, c.comments, 'Erster');
    await write(lea, c.comments, 'Zweiter');
    const reply = await write(c, c.comments, 'Danke', first.id);
    expect(reply).toMatchObject({ parent_id: first.id, author: { name: 'Mira Vale', is_creator: true } });
    // Eine Antwort auf eine Antwort bleibt im selben Gespräch.
    expect((await write(lea, c.comments, 'Gern', reply.id)).parent_id).toBe(first.id);
    const visitor = h.browser();
    const list = await read(visitor, c.comments);
    expect(bodies(list)).toEqual(['Zweiter', 'Erster', 'Danke', 'Gern']);
    expect(list.viewer).toEqual({ role: 'visitor', needs_name: false });
    expect(list.items[0]).toMatchObject({ mine: false, author: { name: 'Lea', is_creator: false } });
    expect((await shown(visitor, c)).comment_count).toBe(4);

    const page = await read(visitor, `${c.comments}?limit=1`);
    expect(bodies(page)).toEqual(['Zweiter']);
    expect(bodies(await read(visitor, `${c.comments}?limit=1&cursor=${page.next_cursor}`))).toEqual([
      'Erster',
      'Danke',
      'Gern',
    ]);
  });

  it('verlangt Anmeldung, Zugang und einen Namen', async () => {
    const c = await creator('follower');
    const lea = await fan(null);
    expect((await h.browser().request('GET', c.comments)).statusCode).toBe(404);
    expect((await h.browser().request('POST', c.comments, { body: 'Hallo' })).statusCode).toBe(401);
    expect((await lea.request('POST', c.comments, { body: 'Hallo' })).statusCode).toBe(404);
    await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect((await read(lea, c.comments)).viewer).toEqual({ role: 'fan', needs_name: true });
    const unnamed = await lea.request('POST', c.comments, { body: 'Hallo' });
    expect(unnamed.json().errors).toMatchObject([{ field: 'author_name', code: 'missing' }]);
    expect((await lea.request('POST', c.comments, { body: '  ' })).statusCode).toBe(422);
    const made = await lea.request('POST', c.comments, { body: 'Hallo', author_name: 'Lea' });
    expect(made.json()).toMatchObject({ mine: true, author: { name: 'Lea' } });
    expect((await read(lea, '/v1/me')).display_name).toBe('Lea');
    // Wer nicht mehr folgt, liest auch nicht mehr mit.
    await lea.request('DELETE', `/v1/creators/${c.handle}/follow`);
    expect((await lea.request('GET', c.comments)).statusCode).toBe(404);
    expect((await lea.request('DELETE', `/v1/comments/${made.json().id}`)).statusCode).toBe(404);
  });

  it('lässt nur eigene Kommentare ändern und löschen', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const comment = await write(lea, c.comments, 'Tippfeler');
    await write(tim, c.comments, 'Antwort', comment.id);
    const url = `/v1/comments/${comment.id}`;
    for (const other of [tim, c]) {
      expect((await other.request('PATCH', url, { body: 'Fremd' })).statusCode).toBe(403);
      expect((await other.request('DELETE', url)).statusCode).toBe(403);
    }
    expect((await lea.request('PATCH', url, { pinned: true })).statusCode).toBe(403);
    const fixed = await lea.request('PATCH', url, { body: 'Tippfehler' });
    expect(fixed.json()).toMatchObject({ body: 'Tippfehler', edited: true });
    expect((await lea.request('DELETE', url)).statusCode).toBe(204);
    // Mit dem Kommentar gehen auch die Antworten darauf.
    expect((await read(tim, c.comments)).items).toEqual([]);
    expect((await shown(tim, c)).comment_count).toBe(0);
    const late = await tim.request('POST', c.comments, { body: 'Zu spät', parent_id: comment.id });
    expect(late.statusCode).toBe(422);
  });

  it('pinnt einen Kommentar an und verbirgt andere', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const one = await write(lea, c.comments, 'Eins');
    const two = await write(lea, c.comments, 'Zwei');
    const patch = (id: string, body: object) => c.request('PATCH', `/v1/comments/${id}`, body);
    await patch(two.id, { pinned: true });
    expect((await patch(one.id, { pinned: true })).json()).toMatchObject({ pinned: true, edited: false });
    expect(
      (await read(tim, c.comments)).items.map((x: { body: string; pinned: boolean }) => [x.body, x.pinned]),
    ).toEqual([
      ['Eins', true],
      ['Zwei', false],
    ]);
    expect((await patch(one.id, { hidden: true })).json()).toMatchObject({ hidden: true, pinned: false });
    expect(bodies(await read(tim, c.comments))).toEqual(['Zwei']);
    expect((await tim.request('PUT', `/v1/comments/${one.id}/reaction`, { emoji: '❤️' })).statusCode).toBe(
      404,
    );
    expect(bodies(await read(lea, c.comments))).toEqual(['Zwei', 'Eins']);
    expect((await shown(tim, c)).comment_count).toBe(1);
    expect((await patch(one.id, { hidden: false })).json().hidden).toBe(false);

    // Was die Plattform gesperrt hat, holt niemand zurück.
    await h.db.comments.update({ where: { id: one.id }, data: { status: 'blocked' } });
    expect((await patch(one.id, { hidden: false })).statusCode).toBe(404);
    expect((await lea.request('PATCH', `/v1/comments/${one.id}`, { body: 'Neu' })).statusCode).toBe(404);
    expect(bodies(await read(lea, c.comments))).toEqual(['Zwei']);
  });

  it('nimmt keine Kommentare an, wo sie ausgeschaltet sind', async () => {
    const c = await creator('public', { comments_enabled: false });
    const lea = await fan();
    expect(code(await lea.request('POST', c.comments, { body: 'Hallo' }))).toEqual([409, 'comments_closed']);
    expect((await read(lea, c.comments)).items).toEqual([]);
    expect((await shown(lea, c)).comment_count).toBeNull();
  });

  it('zeigt die Zahl vor Gesperrtem nur, wenn der Creator das will', async () => {
    const c = await creator('follower');
    await write(c, c.comments, 'Willkommen');
    const visitor = h.browser();
    expect(await shown(visitor, c)).toMatchObject({ has_access: false, comment_count: 1, reactions: [] });
    await h.db.posts.update({
      where: { id: c.postId },
      data: { preview_settings: { blur: 'medium', teaser_length: 280, show: ['title'] } },
    });
    expect((await shown(visitor, c)).comment_count).toBeNull();
  });
});

describe('Reaktionen', () => {
  it('zählt jede Person einmal und lässt sie zurücknehmen', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const url = `/v1/posts/${c.postId}/reaction`;
    for (const who of [lea, lea, tim])
      expect((await who.request('PUT', url, { emoji: '❤️' })).statusCode).toBe(204);
    await lea.request('PUT', url, { emoji: '🔥' });
    expect((await shown(lea, c)).reactions).toEqual([
      { emoji: '❤️', count: 2, mine: true },
      { emoji: '🔥', count: 1, mine: true },
    ]);
    const remove = `${url}?emoji=${encodeURIComponent('❤️')}`;
    expect((await lea.request('DELETE', remove)).statusCode).toBe(204);
    expect((await shown(lea, c)).reactions[0]).toEqual({ emoji: '❤️', count: 1, mine: false });
    expect((await lea.request('PUT', url, { emoji: '🍕' })).statusCode).toBe(422);
    expect((await h.browser().request('PUT', url, { emoji: '❤️' })).statusCode).toBe(401);

    const comment = await write(tim, c.comments, 'Schön');
    await lea.request('PUT', `/v1/comments/${comment.id}/reaction`, { emoji: '❤️' });
    expect((await read(lea, c.comments)).items[0].reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }]);
  });

  it('verlangt Zugang zum Beitrag', async () => {
    const c = await creator('follower');
    const lea = await fan();
    const url = `/v1/posts/${c.postId}/reaction`;
    expect((await lea.request('PUT', url, { emoji: '❤️' })).statusCode).toBe(404);
  });
});
