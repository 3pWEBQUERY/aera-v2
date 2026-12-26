import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';
import { creator, fan, type Client } from './fans';
import {
  newIdentity,
  registration,
  seal,
  openSeal,
  sealFile,
  openFile,
  type Identity,
  type Peer,
  type SecretFile,
  type Binding,
} from '@aera/core/group-seal';
import { blobPath } from '../src/lib/group-security';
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
  const id: string = made.json().id,
    path = root + '/' + id;
  const keys = new Map<Client, Identity>();
  const send = (from: Client, value: string) => from.request('POST', path + '/messages', { seal: value });
  const enroll = async (from: Client) => {
    const key = await newIdentity();
    const r = await from.request(
      'PUT',
      path + '/key',
      await registration(key, from.user.id, keys.get(from)?.public.kid ?? null),
    );
    expect(r.statusCode, r.body).toBe(204);
    keys.set(from, key);
  };
  const join = async (f: Client) => {
    expect((await f.request('PATCH', path, { action: 'accept' })).statusCode).toBe(204);
    if (!keys.has(f)) await enroll(f);
  };
  const compose = async (
    from: Client,
    body: string,
    params: Partial<Binding> = {},
    files: SecretFile[] = [],
    audience?: Identity[],
  ) => {
    const binding: Binding = {
      group: id,
      creator: from === c,
      post: crypto.randomUUID(),
      action: 'post',
      revision: 0,
      reply: null,
      ...params,
    };
    const peers: Peer[] = audience ? [] : (await from.request('GET', path)).json().security.peers;
    return {
      binding,
      value: await seal(keys.get(from)!, audience?.map((k) => k.public) ?? peers, binding, { body, files }),
    };
  };
  await enroll(c);
  return { c, a, b, other, id, path, join, enroll, keys, send, compose };
}
it('trennt Einladungen, verschlüsselte Vorschau, Verlauf und Lesestand nach Beitritt', async () => {
  const { c, a, b, other, id, path, join, compose, send, keys } = await setup();
  expect((await c.request('GET', '/v1/inbox/contacts?q=noa')).json().items).toEqual([
    { id: a.user.id, name: 'Noa', avatar: null },
  ]);
  expect((await c.request('POST', root, { name: 'Fremd', users: [other.user.id] })).statusCode).toBe(409);
  expect((await other.request('GET', path)).statusCode).toBe(404);
  expect((await a.request('GET', list)).json().groups).toMatchObject([{ id, invited: true, unread: 1 }]);
  expect((await send(a, 'a.b.c')).statusCode).toBe(404);
  await join(a);
  const first = await compose(a, 'Privat');
  expect((await send(a, first.value)).statusCode).toBe(204);
  expect((await send(a, first.value)).statusCode).toBe(409);
  expect((await c.request('GET', list + '&as=creator&filter=unread')).json().groups).toMatchObject([
    { id, unread: 1, body: null, encrypted: true },
  ]);
  expect((await c.request('PATCH', path, { action: 'read', seq: 1 })).statusCode).toBe(204);
  expect((await b.request('GET', path)).json()).toMatchObject({
    items: [],
    members: [],
    security: null,
    last: 0,
  });
  expect((await b.request('GET', list)).body).not.toContain(first.value);
  await join(b);
  expect((await b.request('GET', path)).json().items).toEqual([]);
  const early = await compose(b, 'Antwort', { reply: 1 });
  expect((await send(b, early.value)).statusCode).toBe(404);
  const second = await compose(c, 'Hallo', { reply: 1 });
  expect((await send(c, second.value)).statusCode).toBe(204);
  const result = await b.request('GET', path);
  expect(result.json().items).toMatchObject([{ seq: 2, reply: null, body: null, seal: second.value }]);
  expect(result.body).not.toContain(a.user.id);
  expect(result.body).not.toContain('Hallo');
  const item = result.json().items[0];
  expect((await openSeal(keys.get(b)!, item.sender, second.binding, item.seal)).body).toBe('Hallo');
  await b.request('PATCH', path, { action: 'mute', muted: true });
  expect((await b.request('GET', list + '&filter=unread')).json().groups).toEqual([]);
  expect((await a.request('GET', list + '&filter=unread')).json().groups).toHaveLength(1);
  expect((await a.request('GET', path + '?limit=1')).json()).toMatchObject({
    more: true,
    items: [{ seq: 2, reply: { body: null, seq: 1 } }],
  });
  expect((await a.request('GET', path + '?before=2')).json()).toMatchObject({
    more: false,
    items: [{ seq: 1 }],
  });
});
it('prüft Schreibrechte, verschlüsselte Reaktionen, Bearbeitung, Moderation und Wiedereintritt', async () => {
  const { c, a, b, path, join, compose, send } = await setup();
  await join(a);
  await join(b);
  const settings = { action: 'settings', name: 'News', only_admins: true };
  expect((await a.request('PATCH', path, settings)).statusCode).toBe(404);
  await Promise.all(
    [1, 2, 3].map(async (n) =>
      expect((await send(a, (await compose(a, 'Text' + n)).value)).statusCode).toBe(204),
    ),
  );
  const post = (await a.request('GET', path)).json().items[2].id;
  const edit = async (f: Client) =>
    f.request('PATCH', path, {
      action: 'edit',
      seq: 1,
      seal: (await compose(f, 'Korrektur', { post, revision: 1 })).value,
    });
  expect((await edit(b)).statusCode).toBe(404);
  expect((await b.request('PATCH', path, { action: 'delete', seq: 1 })).statusCode).toBe(404);
  expect((await edit(a)).statusCode).toBe(204);
  expect((await edit(a)).statusCode).toBe(409);
  const reaction = await compose(b, '👏', { post, action: 'reaction' });
  expect((await b.request('PATCH', path, { action: 'react', seq: 1, seal: reaction.value })).statusCode).toBe(
    204,
  );
  const history = await a.request('GET', path);
  expect(history.json().items).toMatchObject([
    { seq: 3 },
    { seq: 2 },
    { seq: 1, revision: 1, body: null, reactions: [{ emoji: '', seal: reaction.value }] },
  ]);
  expect(history.body).not.toMatch(/Korrektur|👏/);
  await c.request('PATCH', path, settings);
  expect((await send(b, (await compose(b, 'Hallo')).value)).statusCode).toBe(403);
  await c.request('PATCH', path, { action: 'delete', seq: 1 });
  expect((await b.request('GET', path)).json().items.at(-1)).toMatchObject({
    seal: null,
    reactions: [],
    deleted: true,
  });
  await c.request('PATCH', path, { action: 'remove', user_id: b.user.id });
  expect((await b.request('GET', path)).statusCode).toBe(404);
  await c.request('PATCH', path, { action: 'invite', users: [b.user.id] });
  await join(b);
  expect((await b.request('GET', path)).json().items).toEqual([]);
  await a.request('PATCH', path, { action: 'leave' });
  expect((await a.request('GET', path)).statusCode).toBe(404);
  expect((await c.request('DELETE', path)).statusCode).toBe(204);
  expect((await b.request('GET', path)).statusCode).toBe(404);
});
it('lehnt Klartext, falsche Signaturen, veraltete Empfänger und fremde Schlüssel ab', async () => {
  const { c, a, b, other, path, join, compose, send, keys, enroll } = await setup();
  await join(a);
  const old = await compose(a, 'Geheim');
  const foreign = await newIdentity();
  expect(
    (await other.request('PUT', path + '/key', await registration(foreign, other.user.id, null))).statusCode,
  ).toBe(404);
  expect((await a.request('POST', path + '/messages', { body: 'Klartext' })).statusCode).toBe(422);
  expect((await a.request('PATCH', path, { action: 'edit', seq: 1, body: 'Klartext' })).statusCode).toBe(422);
  expect((await a.request('PATCH', path, { action: 'react', seq: 1, emoji: '👏' })).statusCode).toBe(422);
  expect((await send(c, old.value)).statusCode).toBe(422);
  expect((await send(a, (await compose(a, 'falsch', { group: crypto.randomUUID() })).value)).statusCode).toBe(
    422,
  );
  const extra = await compose(a, 'falsch', {}, [], [...keys.values(), foreign]);
  expect((await send(a, extra.value)).statusCode).toBe(409);
  await join(b);
  expect((await send(a, old.value)).statusCode).toBe(409);
  const obsolete = await compose(c, 'vor Wechsel');
  await enroll(a);
  expect((await send(c, obsolete.value)).statusCode).toBe(409);
  const fresh = await compose(c, 'vor Austritt');
  await b.request('PATCH', path, { action: 'leave' });
  expect((await send(c, fresh.value)).statusCode).toBe(409);
  expect((await c.request('GET', path)).json().items).toEqual([]);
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

it('schützt Dateiinhalt und Namen vor dem Beitritt, nach dem Austritt und nach dem Löschen', async () => {
  const { a, b, c, other, id, path, join, compose, send, keys } = await setup();
  const file = new File(['Private Noten'], 'noten.pdf', { type: 'application/pdf' });
  const start = () => a.request('POST', path + '/files', { bytes: file.size + 16 });
  expect((await start()).statusCode).toBe(404);
  await join(a);
  expect(
    (
      await a.request('POST', '/v1/media', {
        kind: 'file',
        purpose: 'message',
        file_name: 'alt.pdf',
        mime_type: file.type,
        size_bytes: file.size,
        conversation_id: id,
      })
    ).statusCode,
  ).toBe(404);
  const upload = async () => {
    const { id: blob } = (await start()).json();
    const { secret, bytes } = await sealFile(id, blob, file);
    expect(Buffer.from(bytes).toString()).not.toContain('Private Noten');
    h.files.set(blobPath(blob), Buffer.from(bytes));
    const data = await compose(a, '', {}, [secret]);
    const link = async (user: Client) => (await user.request('GET', path + '/files/' + blob)).statusCode;
    expect(await link(c)).toBe(404);
    expect((await send(a, data.value)).statusCode).toBe(204);
    return { link, data, bytes };
  };
  const first = await upload();
  expect([await first.link(c), await first.link(other), await first.link(b)]).toEqual([200, 404, 404]);
  await join(b);
  expect(await first.link(b)).toBe(404);
  const second = await upload();
  expect(await second.link(b)).toBe(200);
  const response = await b.request('GET', path);
  expect(response.body).not.toContain('noten.pdf');
  const msg = response.json().items[0];
  const plain = await openSeal(keys.get(b)!, msg.sender, second.data.binding, msg.seal);
  expect(Buffer.from(await openFile(id, plain.files[0]!, second.bytes)).toString()).toBe('Private Noten');
  await b.request('PATCH', path, { action: 'leave' });
  expect(await second.link(b)).toBe(404);
  for (const seq of [1, 2]) await c.request('PATCH', path, { action: 'delete', seq });
  expect([await first.link(c), await second.link(c)]).toEqual([404, 404]);
});
