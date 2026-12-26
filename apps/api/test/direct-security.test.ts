import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  directContext,
  newIdentity,
  registration,
  seal,
  openSeal,
  sealFile,
  openFile,
  type DirectDirectory,
} from '@aera/core/group-seal';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';
import { blobPath } from '../src/lib/group-security';
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

it('verschlüsselt den Erstkontakt, prüft Empfänger und verweigert Klartext, fremde und abgelöste Schlüssel', async () => {
  const c = await creator(h),
    a = await fan(h, 'Ada'),
    b = await fan(h, 'Nora');
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
  await h.db.follows.create({ data: { creator_id: c.id, user_id: a.user.id } });
  const set = async (who: Client, previous: string | null = null) => {
    const key = await newIdentity();
    const record = await registration(key, who.user.id, previous);
    expect((await b.request('PUT', '/v1/inbox/key', record)).statusCode).toBe(404);
    expect((await who.request('PUT', '/v1/inbox/key', record)).statusCode).toBe(204);
    expect((await who.request('GET', '/v1/inbox/key')).json()).toEqual({
      owner: who.user.id,
      key: key.public,
    });
    return key;
  };
  const fanKey = await set(a);
  const directory = async () =>
    (await a.request('GET', '/v1/inbox/directory?creator_id=' + c.id)).json() as DirectDirectory;
  expect((await directory()).waiting).toBe(1);
  const ownerKey = await set(c);
  const room = await directory();
  const binding = directContext(room, crypto.randomUUID(), false, 'message');
  const plain = { body: 'Meine private Frage', files: [] };
  const begin = (payload: object) => a.request('POST', '/v1/conversations', { creator_id: c.id, ...payload });
  expect((await begin({ body: plain.body })).statusCode).toBe(422);
  expect((await begin({ seal: await seal(fanKey, [fanKey.public], binding, plain) })).statusCode).toBe(409);
  expect((await begin({ seal: await seal(ownerKey, room.peers, binding, plain) })).statusCode).toBe(422);
  const value = await seal(fanKey, room.peers, binding, plain);
  const started = await begin({ seal: value });
  expect(started.statusCode).toBe(201);
  expect(started.body).not.toContain(plain.body);
  const { id, last_message: m } = started.json();
  expect((await openSeal(ownerKey, m.sender, binding, m.seal)).body).toBe(plain.body);
  expect((await begin({ seal: value })).statusCode).toBe(409);
  const path = '/v1/conversations/' + id;
  expect((await b.request('GET', '/v1/inbox/directory?conversation_id=' + id)).statusCode).toBe(404);
  expect((await b.request('GET', path + '/messages')).statusCode).toBe(404);
  expect((await a.request('POST', path + '/messages', { body: plain.body })).statusCode).toBe(422);
  const stale = await seal(fanKey, room.peers, { ...binding, post: crypto.randomUUID() }, plain);
  await set(c, ownerKey.public.kid);
  expect((await a.request('POST', path + '/messages', { seal: stale })).statusCode).toBe(409);
});

it('schützt die Datei und ihren Schlüssel unabhängig vom Begleittext bis zum Kauf', async () => {
  const c = await creator(h),
    a = await fan(h, 'Ada'),
    b = await fan(h, 'Nora');
  await h.db.users.update({ where: { id: c.user.id }, data: { birth_date: new Date('1990-01-02') } });
  await h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      stripe_account_id: 'acct_sale',
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const talk = await h.db.conversations.create({
    data: { creator_id: c.id, user_id: a.user.id, last_message_at: new Date() },
  });
  const url = '/v1/conversations/' + talk.id;
  const fanKey = await newIdentity(),
    creatorKey = await newIdentity();
  for (const [who, key] of [
    [a, fanKey],
    [c, creatorKey],
  ] as const)
    await h.db.inbox_keys.create({ data: { user_id: who.user.id, ...key.public } });
  const room = (
    await c.request('GET', '/v1/inbox/directory?conversation_id=' + talk.id)
  ).json() as DirectDirectory;
  const file = new File(['123'], 'Partitur.pdf', { type: 'application/pdf' });
  const upload = await c.request('POST', url + '/files', { bytes: file.size + 16 });
  expect(upload.statusCode).toBe(201);
  const { id } = upload.json();
  const { bytes, secret } = await sealFile('dm:' + talk.id, id, file);
  h.files.set(blobPath(id), Buffer.from(bytes));
  const post = crypto.randomUUID(),
    price = { currency: 'CHF', amount_minor: 500 };
  const ctx = directContext(room, post, true, 'files', null, 'CHF-500');
  const payload = {
    seal: await seal(creatorKey, room.peers, directContext(room, post, true, 'offer', null, 'CHF-500'), {
      body: 'Nur für dich',
      files: [],
    }),
    file_seal: await seal(creatorKey, room.peers, ctx, { body: '', files: [secret] }),
    unlock_price: price,
  };
  const result = await c.request('POST', url + '/messages', payload);
  expect(result.statusCode, result.body).toBe(201);
  const read = async () => (await a.request('GET', url + '/messages')).json().items[0];
  const get = (who: Client) => who.request('GET', url + '/files/' + id);
  expect((await read()).file_seal).toBeNull();
  expect((await get(a)).statusCode).toBe(404);
  expect((await get(c)).statusCode).toBe(200);
  expect((await get(b)).statusCode).toBe(404);
  await h.db.entitlements.create({
    data: {
      user_id: a.user.id,
      creator_id: c.id,
      resource_type: 'message_unlock',
      resource_id: result.json().unlock.id,
      source_type: 'manual',
      starts_at: new Date(),
    },
  });
  const item = await read();
  expect((await get(a)).statusCode).toBe(200);
  const decrypted = await openSeal(fanKey, item.sender, ctx, item.file_seal);
  expect(new TextDecoder().decode(await openFile('dm:' + talk.id, decrypted.files[0]!, bytes))).toBe('123');
  expect((await get(b)).statusCode).toBe(404);
});
