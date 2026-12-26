import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';
import { creator, fan } from './fans';
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());
const root = '/v1/inbox/groups';
const list = '/v1/conversations?groups=1';
async function setup() {
  const c = await creator(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
  const a = await fan(h, 'Noa'),
    b = await fan(h, 'Lea'),
    other = await fan(h, 'Fremd');
  await h.db.follows.createMany({ data: [a, b].map((f) => ({ creator_id: c.id, user_id: f.user.id })) });
  const made = await c.request('POST', root, { name: 'Atelier', users: [a.user.id, b.user.id] });
  expect(made.statusCode, made.body).toBe(201);
  return { c, a, b, other, id: made.json().id, path: root + '/' + made.json().id };
}
it('zeigt nur eigene Kontakte und Einladungen, trennt Verlauf und Lesestand nach Beitritt', async () => {
  const { c, a, b, other, path, id } = await setup();
  const contacts = await c.request('GET', '/v1/inbox/contacts?q=noa');
  expect(contacts.json().items).toEqual([{ id: a.user.id, name: 'Noa', avatar: null }]);
  expect((await c.request('POST', root, { name: 'Fremd', users: [other.user.id] })).statusCode).toBe(409);
  expect((await other.request('GET', path)).statusCode).toBe(404);
  expect((await a.request('GET', list)).json().groups).toMatchObject([{ id, invited: true, unread: 1 }]);
  expect((await a.request('POST', path + '/messages', { body: 'Vorher' })).statusCode).toBe(404);
  expect((await a.request('PATCH', path, { action: 'accept' })).statusCode).toBe(204);
  expect((await a.request('POST', path + '/messages', { body: 'Privat' })).statusCode).toBe(204);
  expect((await c.request('GET', list + '&as=creator&filter=unread')).json().groups).toMatchObject([
    { id, unread: 1, body: 'Privat' },
  ]);
  expect((await c.request('PATCH', path, { action: 'read', seq: 1 })).statusCode).toBe(204);
  expect((await b.request('GET', path)).json()).toMatchObject({ items: [], members: [], last: 0 });
  expect((await b.request('GET', list)).body).not.toContain('Privat');
  await b.request('PATCH', path, { action: 'accept' });
  expect((await b.request('GET', path)).json().items).toEqual([]);
  expect((await b.request('POST', path + '/messages', { body: 'Antwort', reply_seq: 1 })).statusCode).toBe(
    404,
  );
  await c.request('POST', path + '/messages', { body: 'Hallo', reply_seq: 1 });
  const result = await b.request('GET', path);
  expect(result.json().items).toMatchObject([{ seq: 2, reply: null, body: 'Hallo' }]);
  expect(result.body).not.toContain(a.user.id);
  await b.request('PATCH', path, { action: 'mute', muted: true });
  expect((await b.request('GET', list + '&filter=unread')).json().groups).toEqual([]);
  expect((await a.request('GET', list + '&filter=unread')).json().groups).toHaveLength(1);
  expect((await a.request('GET', path + '?limit=1')).json()).toMatchObject({
    more: true,
    items: [{ seq: 2, reply: { body: 'Privat' } }],
  });
  expect((await a.request('GET', path + '?before=2')).json()).toMatchObject({
    more: false,
    items: [{ seq: 1 }],
  });
});
it('prüft Gruppenverwaltung, Schreibrechte, Reaktionen, Moderation, Wiedereintritt und Löschung', async () => {
  const { c, a, b, path } = await setup();
  for (const f of [a, b]) await f.request('PATCH', path, { action: 'accept' });
  const settings = { action: 'settings', name: 'News', only_admins: true };
  expect((await a.request('PATCH', path, settings)).statusCode).toBe(404);
  await Promise.all([1, 2, 3].map((n) => a.request('POST', path + '/messages', { body: 'Text' + n })));
  expect((await b.request('PATCH', path, { action: 'edit', seq: 1, body: 'Fremd' })).statusCode).toBe(404);
  expect((await b.request('PATCH', path, { action: 'delete', seq: 1 })).statusCode).toBe(404);
  await a.request('PATCH', path, { action: 'edit', seq: 1, body: 'Korrektur' });
  await b.request('PATCH', path, { action: 'react', seq: 1, emoji: '👏' });
  expect((await a.request('GET', path)).json().items).toMatchObject([
    { seq: 3 },
    { seq: 2 },
    { seq: 1, body: 'Korrektur', reactions: [{ emoji: '👏' }] },
  ]);
  await c.request('PATCH', path, settings);
  expect((await b.request('POST', path + '/messages', { body: 'Hallo' })).statusCode).toBe(403);
  await c.request('PATCH', path, { action: 'delete', seq: 1 });
  expect((await b.request('GET', path)).body).not.toContain('Korrektur');
  await c.request('PATCH', path, { action: 'remove', user_id: b.user.id });
  expect((await b.request('GET', path)).statusCode).toBe(404);
  await c.request('PATCH', path, { action: 'invite', users: [b.user.id] });
  await b.request('PATCH', path, { action: 'accept' });
  expect((await b.request('GET', path)).json().items).toEqual([]);
  await a.request('PATCH', path, { action: 'leave' });
  expect((await a.request('GET', path)).statusCode).toBe(404);
  expect((await c.request('DELETE', path)).statusCode).toBe(204);
  expect((await b.request('GET', path)).statusCode).toBe(404);
});
it('beendet den Gruppenzugang bei einer Sperre und gibt ihn beim Entsperren nicht automatisch zurück', async () => {
  const { c, a, path } = await setup();
  await a.request('PATCH', path, { action: 'accept' });
  const dm = await h.db.conversations.create({ data: { creator_id: c.id, user_id: a.user.id } });
  const block = '/v1/conversations/' + dm.id + '/block';
  await c.request('PUT', block);
  expect((await a.request('GET', path)).statusCode).toBe(404);
  expect((await c.request('PATCH', path, { action: 'invite', users: [a.user.id] })).statusCode).toBe(409);
  await c.request('DELETE', block);
  expect((await a.request('GET', path)).statusCode).toBe(404);
});

it('schützt Anhänge vor dem Beitritt, nach dem Austritt und nach dem Löschen', async () => {
  const { c, a, b, other, id, path } = await setup();
  const file = {
    kind: 'file',
    purpose: 'message',
    file_name: 'noten.pdf',
    mime_type: 'application/pdf',
    size_bytes: 3,
    conversation_id: id,
  };
  expect((await a.request('POST', '/v1/media', file)).statusCode).toBe(404);
  await a.request('PATCH', path, { action: 'accept' });
  const { media_id } = (await a.request('POST', '/v1/media', file)).json();
  const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
  h.files.set(storage_key!, Buffer.from('abc'));
  await a.request('POST', '/v1/media/' + media_id + '/complete');
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
  const link = async (user: typeof a) =>
    (await user.request('POST', '/v1/media/' + media_id + '/link')).statusCode;
  const send = () => a.request('POST', path + '/messages', { media_ids: [media_id] });
  expect(await link(c)).toBe(404);
  expect((await send()).statusCode).toBe(204);
  expect([await link(c), await link(other), await link(b)]).toEqual([200, 404, 404]);
  await b.request('PATCH', path, { action: 'accept' });
  expect(await link(b)).toBe(404);
  expect((await send()).statusCode).toBe(204);
  expect(await link(b)).toBe(200);
  await b.request('PATCH', path, { action: 'leave' });
  expect(await link(b)).toBe(404);
  await c.request('PATCH', path, { action: 'delete', seq: 1 });
  await c.request('PATCH', path, { action: 'delete', seq: 2 });
  expect(await link(c)).toBe(404);
});
