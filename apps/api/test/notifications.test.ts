import { wire } from './direct';
import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

const URL = '/v1/me/notification-prefs';
const prefs = async (client: Client) =>
  Object.fromEntries(
    (await client.request('GET', URL))
      .json()
      .prefs.map((p: { kind: string; email_enabled: boolean }) => [p.kind, p.email_enabled]),
  );
const set = (client: Client, creator_id: string, kind: string, email_enabled: boolean) =>
  client.request('PUT', URL, { prefs: [{ creator_id, kind, email_enabled }] });

it('stellt E-Mails je Creator und Art ein', async () => {
  const mira = await creator(h);
  const lea = await fan(h);
  expect((await lea.request('GET', URL)).json()).toEqual({
    push_key: expect.any(String),
    creators: [],
    prefs: [],
  });
  expect((await set(lea, mira.id, 'new_post', true)).statusCode).toBe(422);

  // Wer nur kommentiert, folgt noch nicht: Es gibt nur Antworten.
  await lea.request('POST', mira.comments, { body: 'Schön' });
  expect(await prefs(lea)).toEqual({ comment_reply: true });
  await lea.request('POST', `/v1/creators/${mira.handle}/follow`, { email_opt_in: false });
  expect(await prefs(lea)).toEqual({ new_post: false, live: false, comment_reply: true });

  const changed = await set(lea, mira.id, 'new_post', true);
  expect(changed.statusCode).toBe(200);
  expect(changed.json().creators).toMatchObject([{ id: mira.id, name: 'Mira Vale' }]);
  const where = { user_id: lea.user.id };
  const { email_opt_in_at } = await h.db.follows.findFirstOrThrow({ where });
  expect(email_opt_in_at).not.toBeNull();
  await set(lea, mira.id, 'new_post', true);
  expect((await h.db.follows.findFirstOrThrow({ where })).email_opt_in_at).toEqual(email_opt_in_at);

  await set(lea, mira.id, 'comment_reply', false);
  await set(lea, mira.id, 'comment_reply', false);
  expect(await prefs(lea)).toEqual({ new_post: true, live: true, comment_reply: false });
  expect((await set(lea, mira.id, 'offer', true)).statusCode).toBe(422);
  expect((await set(lea, randomUUID(), 'comment_reply', true)).statusCode).toBe(422);
  expect((await h.browser().request('GET', URL)).statusCode).toBe(401);
});

it('meldet Antworten der Person, der sie gelten, und lässt sie per Link abbestellen', async () => {
  const mira = await creator(h);
  const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
  const write = async (who: Client, body: string, parent_id?: string) =>
    (await who.request('POST', mira.comments, { body, parent_id })).json().id as string;
  const replies = () => h.jobs.filter(([name]) => name === 'reply').map(([, id]) => id);

  const question = await write(lea, 'Wann?');
  await write(lea, 'Ergänzung', question);
  expect(replies()).toEqual([]);
  const answer = await write(mira, 'Morgen', question);
  const more = await write(tom, 'Super', answer);
  expect(replies()).toEqual([answer, more]);
  expect(h.replies.map((job) => job.user_id)).toEqual([lea.user.id, mira.user.id]);
  expect(h.pushes.splice(0).filter((job) => job.kind === 'comment_reply')).toEqual(
    h.replies.map((job) => ({ kind: 'comment_reply', ...job })),
  );

  await lea.request('POST', `/v1/creators/${mira.handle}/follow`, { email_opt_in: true });
  const token = randomUUID();
  await h.db.email_messages.create({
    data: {
      creator_id: mira.id,
      user_id: lea.user.id,
      to_email: 'lea@example.com',
      kind: 'comment_reply',
      unsubscribe_token_hash: hashToken(token),
    },
  });
  expect((await h.browser().request('POST', '/v1/email-unsubscribe', { token })).statusCode).toBe(204);
  expect(await prefs(lea)).toEqual({ new_post: true, live: true, comment_reply: false });
});

it('meldet dem Fan Nachrichten des Creators und lässt sie per Link abbestellen', async () => {
  const [mira, lea] = [await creator(h), await fan(h)];
  await h.db.creator_features.create({ data: { creator_id: mira.id, feature: 'inbox', enabled: true } });
  await h.db.inbox_settings.create({ data: { creator_id: mira.id, who_can_write: 'everyone' } });
  const talk = await lea.request('POST', '/v1/conversations', {
    creator_id: mira.id,
    ...(await wire(h, lea, { creator_id: mira.id, user_id: lea.user.id }, 'Hallo')),
  });
  expect(talk.statusCode).toBe(201);
  const path = `/v1/conversations/${talk.json().id}/messages`;
  const answer = await mira.request('POST', path, await wire(h, mira, talk.json().id, 'Hallo Lea'));
  const thanks = await lea.request('POST', path, await wire(h, lea, talk.json().id, 'Danke'));
  // Beide Seiten; wer nichts davon will, stellt es ab.
  expect(h.jobs.filter(([name]) => name === 'message').map(([, id]) => id)).toEqual([
    talk.json().last_message.id,
    answer.json().id,
    thanks.json().id,
  ]);
  expect(h.pushes).toEqual(
    [talk.json().last_message, answer.json(), thanks.json()].map(({ id }) => ({ kind: 'message', id })),
  );
  expect(await prefs(mira)).toEqual({ creator_tasks: true, post_comment: false });
  expect((await set(mira, mira.id, 'creator_tasks', false)).statusCode).toBe(200);
  expect(await prefs(mira)).toEqual({ creator_tasks: false, post_comment: false });
  expect((await set(lea, mira.id, 'creator_tasks', false)).statusCode).toBe(422);
  expect(await prefs(lea)).toEqual({ message: true, comment_reply: true });

  const token = randomUUID();
  await h.db.email_messages.create({
    data: {
      creator_id: mira.id,
      user_id: lea.user.id,
      to_email: 'lea@example.com',
      kind: 'message',
      unsubscribe_token_hash: hashToken(token),
    },
  });
  await h.browser().request('POST', '/v1/email-unsubscribe', { token });
  expect(await prefs(lea)).toEqual({ message: false, comment_reply: true });
  expect((await set(lea, mira.id, 'message', true)).statusCode).toBe(200);
  expect(await prefs(lea)).toEqual({ message: true, comment_reply: true });
});

it('stellt Mitteilungen getrennt von E-Mails ein', async () => {
  const mira = await creator(h);
  const lea = await fan(h);
  await lea.request('POST', `/v1/creators/${mira.handle}/follow`, { email_opt_in: false });
  const change = (data: object) =>
    lea.request('PUT', URL, { prefs: [{ creator_id: mira.id, kind: 'new_post', ...data }] });
  const saved = async () => (await lea.request('GET', URL)).json().prefs[0];
  expect(await saved()).toMatchObject({ kind: 'new_post', email_enabled: false, push_enabled: true });
  expect((await change({ push_enabled: false })).statusCode).toBe(200);
  expect(await saved()).toMatchObject({ email_enabled: false, push_enabled: false });
  await change({ email_enabled: true });
  expect(await saved()).toMatchObject({ email_enabled: true, push_enabled: false });
  await change({ push_enabled: true });
  expect(await saved()).toMatchObject({ email_enabled: true, push_enabled: true });
  expect((await change({})).statusCode).toBe(422);
});

it('merkt sich je Sitzung ein Gerät und gibt es beim Wechsel des Kontos weiter', async () => {
  const PUSH = '/v1/me/push-subscription';
  const keys = {
    p256dh: Buffer.alloc(65, 4).toString('base64url'),
    auth: Buffer.alloc(16, 1).toString('base64url'),
  };
  const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const owners = async () =>
    (await h.db.push_subscriptions.findMany({ orderBy: { created_at: 'asc' } })).map((s) => s.user_id);
  expect((await lea.request('PUT', PUSH, { endpoint, ...keys })).statusCode).toBe(204);
  expect((await lea.request('PUT', PUSH, { endpoint: `${endpoint}2`, ...keys })).statusCode).toBe(204);
  expect(await owners()).toEqual([lea.user.id]);
  await tom.request('PUT', PUSH, { endpoint: `${endpoint}2`, ...keys });
  expect(await owners()).toEqual([tom.user.id]);

  for (const wrong of [{ endpoint: 'https://intern.example/x' }, { auth: 'kurz' }, { p256dh: 'kurz' }])
    expect((await lea.request('PUT', PUSH, { endpoint, ...keys, ...wrong })).statusCode).toBe(422);
  expect((await h.browser().request('PUT', PUSH, { endpoint, ...keys })).statusCode).toBe(401);
  expect((await tom.request('DELETE', PUSH)).statusCode).toBe(204);
  expect(await owners()).toEqual([]);
});

it('meldet dem Creator neue Kommentare an der Glocke, ohne E-Mail und abschaltbar', async () => {
  const mira = await creator(h);
  const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
  h.pushes.length = 0;
  const write = async (who: Client, body: string, parent_id?: string) =>
    (await who.request('POST', mira.comments, { body, parent_id })).json().id as string;
  const notices = async (who: Client) => (await who.request('GET', '/v1/community-notices')).json();

  const first = await write(lea, 'Wo ist das?');
  const own = await write(mira, 'Am See', first);
  // Antwortet jemand dem Creator, kommt aufs Gerät nur die Antwort.
  await write(tom, 'Schön', own);
  const list = await notices(mira);
  expect(list.unread).toBe(2);
  expect(list.items).toMatchObject([
    { kind: 'post_comment', actor: 'Tom', excerpt: 'Schön', read: false, thread: null },
    { kind: 'post_comment', actor: 'Lea', excerpt: 'Wo ist das?', read: false },
  ]);
  expect(list.items[0].path).toMatch(/^\/beitrag\/.+#kommentare$/);
  expect(h.pushes.map((job) => job.kind)).toEqual(['post_comment', 'comment_reply', 'comment_reply']);
  expect((await notices(lea)).items).toEqual([]);

  // Wer den Beitrag öffnet, hat sie gesehen. Gelöschtes verschwindet.
  const { post } = list.items[0];
  await tom.request('POST', '/v1/community-notices/read', { post_id: post.id });
  expect((await notices(mira)).unread).toBe(2);
  await mira.request('POST', '/v1/community-notices/read', { kind: 'post_comment', post_id: post.id });
  expect((await notices(mira)).unread).toBe(0);
  await lea.request('DELETE', `/v1/comments/${first}`);
  expect((await notices(mira)).items).toHaveLength(1);

  const pref = { creator_id: mira.id, kind: 'post_comment' };
  expect((await mira.request('PUT', URL, { prefs: [{ ...pref, email_enabled: true }] })).statusCode).toBe(
    422,
  );
  expect((await lea.request('PUT', URL, { prefs: [{ ...pref, push_enabled: false }] })).statusCode).toBe(422);
  expect((await mira.request('PUT', URL, { prefs: [{ ...pref, push_enabled: false }] })).statusCode).toBe(
    200,
  );
  h.pushes.length = 0;
  await write(lea, 'Noch einer');
  expect((await notices(mira)).unread).toBe(0);
  expect(h.pushes).toEqual([]);
});

it('bindet ein iOS-Gerät an genau eine Mitgliedersitzung und akzeptiert keine fremden Ziele', async () => {
  const lea = await fan(h, 'Lea');
  const tom = await fan(h, 'Tom');
  const url = '/v1/me/ios-push';
  const device = { token: 'af'.repeat(32), environment: 'sandbox' };
  const endpoint = 'apns://api.sandbox.push.apple.com/' + device.token;
  expect((await h.browser().request('PUT', url, device)).statusCode).toBe(401);
  for (const wrong of [
    { token: 'abcd' },
    { environment: 'other' },
    { token: '../' + device.token },
    { endpoint: 'https://example.com/' },
  ]) {
    expect((await lea.request('PUT', url, { ...device, ...wrong })).statusCode).toBe(422);
  }
  for (const client of [lea, tom]) {
    expect((await client.request('PUT', url, device)).statusCode).toBe(204);
    const stored = await h.db.push_subscriptions.findUnique({ where: { endpoint } });
    expect(stored?.user_id).toBe(client.user.id);
  }
  expect((await tom.request('DELETE', '/v1/me/push-subscription')).statusCode).toBe(204);
  expect(await h.db.push_subscriptions.findUnique({ where: { endpoint } })).toBeNull();
});

it('trennt Mac und iOS und bindet die Mac-Zustellung an die aktive Sitzung', async () => {
  const a = await fan(h, 'Mac');
  const b = await fan(h, 'Phone');
  const device = { token: 'bd'.repeat(32), environment: 'production' };
  const api = '/v1/me/mac-push';
  const endpoint = 'apns://api.push.apple.com/mac/' + device.token;
  expect((await h.browser().request('PUT', api, device)).statusCode).toBe(401);
  expect((await a.request('PUT', api, { ...device, topic: 'other' })).statusCode).toBe(422);
  expect((await a.request('PUT', api, { ...device, token: '../abc' })).statusCode).toBe(422);
  expect((await b.request('PUT', '/v1/me/ios-push', device)).statusCode).toBe(204);
  expect((await a.request('PUT', api, device)).statusCode).toBe(204);
  expect((await h.db.push_subscriptions.findUnique({ where: { endpoint } }))?.user_id).toBe(a.user.id);
  expect((await a.request('DELETE', '/v1/me/push-subscription')).statusCode).toBe(204);
  expect(await h.db.push_subscriptions.findUnique({ where: { endpoint } })).toBeNull();
  const phone = 'apns://api.push.apple.com/' + device.token;
  expect((await h.db.push_subscriptions.findUnique({ where: { endpoint: phone } }))?.user_id).toBe(b.user.id);
});
