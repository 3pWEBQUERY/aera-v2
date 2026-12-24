import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

type Owner = Awaited<ReturnType<typeof creator>>;
const text = (value: string, styles?: object[]) => [
  { kind: 'paragraph', content: { text: value, ...(styles && { styles }) } },
];

async function call(
  client: Client | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
) {
  const response = await (client ?? h.browser()).request(method, `/v1${path}`, body);
  return { status: response.statusCode, json: response.body ? response.json() : null };
}
async function ok(...args: Parameters<typeof call>) {
  const { status, json } = await call(...args);
  expect(status, JSON.stringify(json)).toBeLessThan(300);
  return json;
}
const codeOf = async (...args: Parameters<typeof call>) => {
  const { status, json } = await call(...args);
  return `${status} ${json?.errors?.[0]?.code ?? json?.code}`;
};
async function follower(c: Owner, name: string) {
  const client = await fan(h, name);
  await h.db.follows.create({ data: { creator_id: c.id, user_id: client.user.id } });
  return client;
}
async function setup(settings: object = {}) {
  const c = await creator(h);
  const chat = await ok(c, 'POST', '/forums', { kind: 'chat', name: 'Lounge', ...settings });
  return { c, chat };
}
const say = (client: Client, chat: { id: string }, value: string, more: object = {}) =>
  ok(client, 'POST', `/chats/${chat.id}/messages`, { blocks: text(value), ...more });
const read = (client: Client | null, chat: { id: string }, query = '') =>
  ok(client, 'GET', `/chats/${chat.id}/messages${query}`);
const texts = (list: { items: { blocks: { content: { text: string } }[] }[] }) =>
  list.items.map((m) => m.blocks[0]?.content.text ?? null);

it('richtet Kanäle neben Foren ein und hält beide auseinander (C-1)', async () => {
  const { c, chat } = await setup();
  expect(chat).toMatchObject({ kind: 'chat', slug: 'lounge', auto: { seconds_between: 0 } });
  const forum = await ok(c, 'POST', '/forums', { name: 'Allgemein' });
  const names = async (kind: string) =>
    (await ok(null, 'GET', `/creators/${c.handle}/forums?kind=${kind}`)).items.map(
      (f: { name: string }) => f.name,
    );
  expect([await names('chat'), await names('forum')]).toEqual([['Lounge'], ['Allgemein']]);
  await ok(c, 'PUT', '/forums/order', { forum_ids: [chat.id] });

  // Das Thema hinter dem Kanal ist auf keinem Weg des Forums zu erreichen.
  const hidden = await h.db.forum_threads.findFirstOrThrow({ where: { forum_id: chat.id } });
  for (const [method, path, body] of [
    ['GET', `/forums/${chat.id}/threads`],
    ['POST', `/forums/${chat.id}/threads`, { type: 'text', title: 'Nein' }],
    ['PATCH', `/threads/${hidden.id}`, { title: 'Nein' }],
    ['DELETE', `/threads/${hidden.id}`],
    ['GET', `/threads/${hidden.id}/comments`],
    ['POST', `/threads/${hidden.id}/comments`, { blocks: text('Nein') }],
    ['GET', `/creators/${c.handle}/forums/lounge/threads/chat`],
    ['POST', '/community-reports', { thread_id: hidden.id }],
    ['GET', `/chats/${forum.id}/messages`],
  ] as const)
    expect((await call(c, method, path, body)).status, `${method} ${path}`).toBe(404);
  await ok(c, 'PATCH', `/forums/${chat.id}`, { name: 'Salon' });
  expect((await h.db.forum_threads.findUniqueOrThrow({ where: { id: hidden.id } })).title).toBe('Salon');
});

it('lässt nur schreiben und lesen, wer Zugang hat (C-1)', async () => {
  const c = await creator(h);
  const tier = await h.db.tiers.create({
    data: { creator_id: c.id, name: 'Gold', rank: 1, status: 'published' },
  });
  const rule = (action: string, kind = 'tier') => ({
    action,
    kind,
    ...(kind === 'tier' && { tier_id: tier.id }),
  });
  const chat = await ok(c, 'POST', '/forums', {
    kind: 'chat',
    name: 'Gold',
    access: [rule('read', 'follower'), rule('thread'), rule('comment')],
  });
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  await h.db.entitlements.create({
    data: {
      user_id: tom.user.id,
      creator_id: c.id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
      starts_at: new Date(Date.now() - 100 * 86_400_000),
    },
  });
  const message = await say(tom, chat, 'Hallo');
  expect(message.author).toMatchObject({ name: 'Tom', badge: { tier: 'Gold', months: 3 } });
  expect(await codeOf(null, 'GET', `/chats/${chat.id}/messages`)).toBe('403 forum_locked');
  expect(texts(await read(lea, chat))).toEqual(['Hallo']);
  expect(await codeOf(lea, 'POST', `/chats/${chat.id}/messages`, { blocks: text('Ich auch') })).toBe(
    '403 forum_locked',
  );
  const react = { emoji: '🔥', on: true };
  expect(await codeOf(lea, 'PUT', `/chats/${chat.id}/messages/${message.id}/reactions`, react)).toBe(
    '403 forum_locked',
  );

  // Das Profil zeigt Stufe und Dauer, aber nur, wer den Kanal lesen darf (C-4).
  const profile = `/creators/${c.handle}/community/members/${tom.user.id}`;
  expect(await ok(lea, 'GET', profile)).toMatchObject({
    name: 'Tom',
    badge: { tier: 'Gold', months: 3 },
    entry_count: 1,
    ban: null,
  });
  expect((await call(await fan(h, 'Fremd'), 'GET', profile)).status).toBe(404);
  await ok(c, 'POST', `/creators/${c.handle}/moderation/bans`, {
    user_id: tom.user.id,
    kind: 'mute',
    reason: 'Zu laut',
    days: 1,
  });
  expect(await codeOf(tom, 'POST', `/chats/${chat.id}/messages`, { blocks: text('Doch') })).toBe('403 muted');
  expect((await ok(c, 'GET', profile)).ban).toMatchObject({ kind: 'mute' });
  expect((await ok(lea, 'GET', profile)).ban).toBeNull();
});

it('blättert, antwortet in Unterhaltungen und zählt Ungelesenes (C-1, C-2)', async () => {
  const { c, chat } = await setup();
  const [lea, tom, ida] = [await follower(c, 'Lea'), await follower(c, 'Tom'), await follower(c, 'Ida')];
  await ok(lea, 'PUT', `/chats/${chat.id}/read`);
  const sent = [];
  for (const word of ['eins', 'zwei', 'drei', 'vier']) sent.push(await say(tom, chat, word));
  const unread = async () => (await ok(lea, 'GET', `/creators/${c.handle}/forums?kind=chat`)).items[0].unread;
  expect(await unread()).toBe(4);
  await ok(lea, 'PUT', `/chats/${chat.id}/read`);
  expect(await unread()).toBe(0);

  const last = await read(lea, chat, '?limit=2');
  expect([texts(last), last.more]).toEqual([['drei', 'vier'], true]);
  const back = await read(lea, chat, `?limit=2&before=${last.items[0].id}`);
  expect([texts(back), back.more]).toEqual([['eins', 'zwei'], false]);
  expect(texts(await read(lea, chat, `?limit=2&from=${sent[1].id}`))).toEqual(['zwei', 'drei']);

  const reply = await say(lea, chat, 'Antwort', { parent_id: sent[0].id });
  expect(texts(await read(tom, chat))).toEqual(['eins', 'zwei', 'drei', 'vier']);
  expect(texts(await read(tom, chat, `?parent_id=${sent[0].id}`))).toEqual(['Antwort']);
  expect(await ok(tom, 'GET', `/chats/${chat.id}/messages/${sent[0].id}`)).toMatchObject({ reply_count: 1 });
  const deeper = { blocks: text('Tiefer'), parent_id: reply.id };
  expect(await codeOf(tom, 'POST', `/chats/${chat.id}/messages`, deeper)).toBe('422 not_found');

  // Eine Unterhaltung meldet sich bei allen, die darin geschrieben haben, sonst nur bei Erwähnten.
  await say(ida, chat, 'Auch', { parent_id: sent[0].id });
  const notices = async (client: Client) =>
    (await ok(client, 'GET', '/community-notices')).items.map((n: { kind: string; path: string }) => [
      n.kind,
      n.path.split('?')[0],
    ]);
  expect(await notices(tom)).toHaveLength(2);
  expect(await notices(lea)).toEqual([['reply', '/chat/lounge']]);
  const mention = [{ type: 'mention', from: 0, to: 4, user_id: ida.user.id }];
  await ok(tom, 'POST', `/chats/${chat.id}/messages`, { blocks: text('@Ida schau', mention) });
  expect(await notices(ida)).toEqual([['mention', '/chat/lounge']]);

  // Gelöschtes mit Antworten bleibt als Platzhalter, sonst verschwindet es.
  await ok(tom, 'DELETE', `/forum-comments/${sent[0].id}`);
  await ok(tom, 'DELETE', `/forum-comments/${sent[1].id}`);
  const after = await read(lea, chat);
  expect(after.items[0]).toMatchObject({ status: 'deleted', author: null, reply_count: 2 });
  expect(texts(after)).toEqual([null, 'drei', 'vier', '@Ida schau']);
  expect((await call(lea, 'GET', `/chats/${chat.id}/messages/${sent[1].id}`)).status).toBe(404);
  await ok(tom, 'PATCH', `/forum-comments/${sent[2].id}`, { blocks: text('3') });
  expect((await read(lea, chat)).items[1]).toMatchObject({ edited: true });
  expect(
    await codeOf(tom, 'PATCH', `/forum-comments/${sent[2].id}`, { blocks: text('x'.repeat(4001)) }),
  ).toBe('422 too_long');
});

it('zeigt Bilder und Reaktionen (C-2)', async () => {
  const { c, chat } = await setup();
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  const upload = (client: Client, kind: string, mime_type: string) =>
    call(client, 'POST', '/media', {
      kind,
      purpose: 'community',
      forum_id: chat.id,
      file_name: 'a',
      mime_type,
      size_bytes: 10,
    });
  expect((await upload(lea, 'video', 'video/mp4')).status).toBe(422);
  const { media_id } = (await upload(lea, 'image', 'image/png')).json;
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
  await h.db.media_variants.create({
    data: { media_id, kind: 'display', storage_key: 'x/chat', mime_type: 'image/webp' },
  });
  h.files.set('x/chat', Buffer.from('klar'));
  const body = { media_ids: [media_id] };
  expect(await codeOf(tom, 'POST', `/chats/${chat.id}/messages`, body)).toBe('422 not_found');
  expect(await codeOf(lea, 'POST', `/chats/${chat.id}/messages`, {})).toMatch(/^422/);
  const message = await ok(lea, 'POST', `/chats/${chat.id}/messages`, body);
  expect(message.media).toHaveLength(1);
  expect(await codeOf(lea, 'POST', `/chats/${chat.id}/messages`, body)).toBe('422 not_found');
  const image = async (client: Client | null, variant = 'display') =>
    (await (client ?? h.browser()).request('GET', `/v1/images/${media_id}/${variant}`)).statusCode;
  expect([await image(tom), await image(null), await image(null, 'blur')]).toEqual([200, 404, 404]);

  const react = (client: Client, emoji: string, on = true) =>
    ok(client, 'PUT', `/chats/${chat.id}/messages/${message.id}/reactions`, { emoji, on });
  await react(tom, '🔥');
  await react(lea, '🔥');
  expect((await react(tom, '🎉')).reactions).toEqual([
    { emoji: '🔥', count: 2, mine: true },
    { emoji: '🎉', count: 1, mine: true },
  ]);
  expect((await react(tom, '🔥', false)).reactions[0]).toEqual({ emoji: '🔥', count: 1, mine: false });

  await ok(c, 'POST', `/creators/${c.handle}/moderation/decisions`, {
    action: 'remove',
    comment_ids: [message.id],
    reason: 'Unscharf',
  });
  expect([await image(tom), await image(lea), await image(c)]).toEqual([404, 200, 200]);
  expect(await read(tom, chat)).toEqual({ items: [], more: false });
  expect((await read(lea, chat)).items[0]).toMatchObject({ status: 'removed', status_reason: 'Unscharf' });
});

it('teilt Wortfilter, Warteschlange und Meldungen mit den Foren (C-3)', async () => {
  const { c, chat } = await setup();
  const [lea, tom] = [await follower(c, 'Lea'), await follower(c, 'Tom')];
  const site = `/creators/${c.handle}/moderation`;
  await ok(c, 'PUT', `${site}/word-filters`, { items: [{ word: 'gewinnspiel', action: 'hold' }] });
  const held = await say(lea, chat, 'Tolles Gewinnspiel');
  expect(held.status).toBe('pending');
  expect(texts(await read(tom, chat))).toEqual([]);
  const { items } = await ok(c, 'GET', `${site}/queue?status=pending`);
  expect(items).toMatchObject([
    { id: held.id, path: `/chat/lounge?nachricht=${held.id}`, images: 0, forum: { name: 'Lounge' } },
  ]);
  await ok(c, 'POST', `${site}/decisions`, { action: 'approve', comment_ids: [held.id] });
  expect(texts(await read(tom, chat))).toEqual(['Tolles Gewinnspiel']);
  await ok(tom, 'POST', '/community-reports', { comment_id: held.id, reason: 'Werbung' });
  expect((await ok(c, 'GET', `${site}/queue?status=reported`)).items).toHaveLength(1);
  await ok(c, 'POST', `${site}/decisions`, { action: 'remove', comment_ids: [held.id], reason: 'Werbung' });
  expect((await ok(c, 'GET', `${site}/log`)).items[0].thread).toEqual({
    title: 'Lounge',
    path: `/chat/lounge?nachricht=${held.id}`,
  });
});

it('meldet Änderungen sofort an alle, die den Kanal lesen dürfen (C-1)', async () => {
  const { c, chat } = await setup();
  const [lea, tom, fremd] = [await follower(c, 'Lea'), await follower(c, 'Tom'), await fan(h, 'Fremd')];
  const got: string[] = [];
  // Der Chat läuft auf der Adresse des Creators.
  const origin = h.app.ctx.env.WEB_ORIGIN.replace('://', `://${c.handle}.`);
  const sockets = await Promise.all(
    Object.entries({ lea, fremd }).map(async ([name, client]) => {
      const request: object = {
        socket: { remoteAddress: '127.0.0.1' },
        headers: { origin, cookie: `session=${client.cookies.session ?? ''}` },
      };
      const socket = await h.app.injectWS(`/v1/realtime?creator=${c.handle}`, request);
      socket.on('message', (data) => got.push(`${name} ${data}`));
      return socket;
    }),
  );
  const topic = `realtime:chat:${c.id}`;
  await expect.poll(async () => h.redis.pubsub('CHANNELS', topic)).toEqual([topic]);
  await expect.poll(async () => h.redis.pubsub('CHANNELS', `realtime:user:${fremd.user.id}`)).toHaveLength(1);
  const { id } = await say(tom, chat, 'Hallo');
  const event = JSON.stringify({ type: 'chat', forum_id: chat.id, id, parent_id: null });
  await expect.poll(() => got).toEqual([`lea ${event}`]);
  await ok(tom, 'DELETE', `/forum-comments/${id}`);
  await expect.poll(() => got).toEqual([`lea ${event}`, `lea ${event}`]);
  sockets.forEach((socket) => socket.terminate());
});
