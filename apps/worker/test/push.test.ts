import { randomUUID } from 'node:crypto';
import type { PushJob } from '@aera/core/queues';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { queueLiveNotices } from '@aera/db/channels';
import { queueLivePushes, queuePostPushes, sendPushNotice, type PushText, type SendPush } from '../src/push';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let mira: string;
let lea: string;
let sent: [endpoint: string, text: PushText][] = [];
let answer: (endpoint: string) => 'sent' | 'gone' = () => 'sent';
const push: SendPush = async ({ endpoint }, text) => {
  const result = answer(endpoint);
  if (result === 'sent') sent.push([endpoint, text]);
  return result;
};
const send = (job: PushJob) => sendPushNotice({ db, push }, job);

/** Angemeldetes Gerät mit eingeschalteten Mitteilungen. */
async function device(user_id: string) {
  const { id: session_id } = await db.sessions.create({
    data: {
      user_id,
      token_hash: new Uint8Array(Buffer.from(randomUUID())),
      expires_at: new Date(Date.now() + 60_000),
    },
  });
  const endpoint = `https://fcm.googleapis.com/${randomUUID()}`;
  await db.push_subscriptions.create({ data: { user_id, session_id, endpoint, p256dh: 'p', auth: 'a' } });
  return { session_id, endpoint };
}
const post = (kind: 'public' | 'followers' | 'purchase' = 'public', data: object = {}) =>
  db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Nachtfahrt',
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind } },
      ...data,
    },
  });
const turnOff = (user_id: string, kind: string) =>
  db.notification_prefs.create({ data: { user_id, creator_id, kind, push_enabled: false } });

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: mira } = await db.users.create({ data: { email: 'mira@example.com' } }));
  ({ id: lea } = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } }));
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: mira, handle: 'mira', name: 'Mira Vale', status: 'published' },
  }));
  await db.follows.create({ data: { creator_id, user_id: lea } });
}, 60_000);
beforeEach(async () => {
  sent = [];
  answer = () => 'sent';
  await db.sessions.deleteMany();
  await db.notification_prefs.deleteMany();
  await db.posts.updateMany({ data: { push_sent_at: new Date() } });
});
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('meldet einen Beitrag einmal allen, die folgen, ihn lesen dürfen und ein Gerät haben', async () => {
  await device(mira);
  const { endpoint } = await device(lea);
  const { id: tom } = await db.users.create({ data: { email: 'tom@example.com' } });
  await db.follows.create({ data: { creator_id, user_id: tom } });
  const open = await post();
  await post('purchase');
  await post('public', { published_at: new Date(Date.now() - 2 * 24 * 3600_000) });
  await post('public', { status: 'draft', published_at: null });

  const jobs: PushJob[] = [];
  const collect = async (list: PushJob[]) => jobs.push(...list);
  await queuePostPushes(db, collect);
  await queuePostPushes(db, collect);
  expect(jobs).toEqual([{ kind: 'new_post', id: open.id, user_id: lea }]);

  expect(await send(jobs[0]!)).toBe('sent');
  expect(sent).toEqual([
    [
      endpoint,
      {
        title: 'Mira Vale',
        body: 'Nachtfahrt',
        path: `/c/mira/beitrag/${open.slug}`,
        tag: `post-${open.id}`,
      },
    ],
  ]);

  // Zwischen Auftrag und Versand kann sich alles ändern.
  await turnOff(lea, 'new_post');
  expect(await send(jobs[0]!)).toBe('obsolete');
  await db.notification_prefs.deleteMany();
  await db.posts.update({ where: { id: open.id }, data: { status: 'archived' } });
  expect(await send(jobs[0]!)).toBe('obsolete');
  await post();
  await turnOff(lea, 'new_post');
  expect(await queuePostPushes(db, collect)).toBe(1);
  expect(jobs).toHaveLength(1);
});

it('schickt an alle Geräte, ausser an abgemeldete, und vergisst, was es nicht mehr gibt', async () => {
  const [phone, laptop, old, stale] = [
    await device(lea),
    await device(lea),
    await device(lea),
    await device(lea),
  ];
  await db.sessions.update({ where: { id: old.session_id }, data: { revoked_at: new Date() } });
  await db.sessions.update({ where: { id: stale.session_id }, data: { expires_at: new Date(0) } });
  const { id } = await post();
  answer = (endpoint) => (endpoint === laptop.endpoint ? 'gone' : 'sent');
  expect(await send({ kind: 'new_post', id, user_id: lea })).toBe('sent');
  expect(sent.map(([endpoint]) => endpoint)).toEqual([phone.endpoint]);
  expect(await db.push_subscriptions.count({ where: { endpoint: laptop.endpoint } })).toBe(0);

  answer = () => {
    throw new Error('503');
  };
  await expect(send({ kind: 'new_post', id, user_id: lea })).rejects.toThrow('503');
  expect(await sendPushNotice({ db, push: null }, { kind: 'new_post', id, user_id: lea })).toBe('off');
});

it('meldet Nachrichten der anderen Seite, solange sie ungelesen sind', async () => {
  await device(mira);
  await device(lea);
  const talk = await db.conversations.create({ data: { creator_id, user_id: lea } });
  const write = async (from_creator: boolean, body: string | null) =>
    (
      await db.messages.create({
        data: {
          creator_id,
          conversation_id: talk.id,
          sender_user_id: from_creator ? mira : lea,
          from_creator,
          body,
        },
      })
    ).id;
  await send({ kind: 'message', id: await write(false, `Hallo\n\n${'a'.repeat(300)}`) });
  const id = await write(true, null);
  await send({ kind: 'message', id });
  expect(sent.map(([, text]) => text)).toMatchObject([
    { title: 'Lea', path: `/studio/postfach/${talk.id}`, tag: `gespraech-${talk.id}` },
    { title: 'Mira Vale', body: 'Anhang', path: `/postfach/${talk.id}` },
  ]);
  expect(sent[0]![1].body).toHaveLength(200);
  expect(sent[0]![1].body.startsWith('Hallo aaa')).toBe(true);

  await db.conversations.update({ where: { id: talk.id }, data: { user_read_at: new Date() } });
  expect(await send({ kind: 'message', id })).toBe('obsolete');
  await turnOff(mira, 'creator_tasks');
  expect(await send({ kind: 'message', id: await write(false, 'Noch da?') })).toBe('obsolete');
});

it('meldet Antworten im Forum, ohne Verdecktes zu verraten', async () => {
  await device(lea);
  await db.users.update({ where: { id: lea }, data: { locale: 'de' } });
  await db.creator_features.create({ data: { creator_id, feature: 'forum', enabled: true } });
  const { id: forum_id } = await db.forums.create({ data: { creator_id, name: 'Küche', slug: 'kueche' } });
  await db.forum_access_rules.create({ data: { creator_id, forum_id, action: 'read', kind: 'public' } });
  const { id: thread_id } = await db.forum_threads.create({
    data: { creator_id, forum_id, user_id: lea, type: 'text', title: 'Teig reisst', slug: 'teig-reisst' },
  });
  const comment_id = randomUUID();
  await db.forum_comments.create({
    data: {
      id: comment_id,
      path: [comment_id],
      creator_id,
      forum_id,
      thread_id,
      user_id: mira,
      blocks: [
        {
          kind: 'paragraph',
          content: { text: 'Es war die Butter', styles: [{ type: 'spoiler', from: 11, to: 17 }] },
        },
      ],
    },
  });
  const { id } = await db.community_notices.create({
    data: { creator_id, user_id: lea, kind: 'reply', thread_id, comment_id, actor_user_id: mira },
  });
  expect(await send({ kind: 'community', id })).toBe('sent');
  expect(sent[0]![1]).toEqual({
    title: 'Mira Vale hat in «Teig reisst» geantwortet',
    body: 'Es war die …',
    path: `/c/mira/forum/kueche/teig-reisst?ast=${comment_id}`,
    tag: `thema-${thread_id}`,
  });
  await turnOff(lea, 'community');
  expect(await send({ kind: 'community', id })).toBe('obsolete');
  await db.community_notices.update({ where: { id }, data: { read_at: new Date() } });
  expect(await send({ kind: 'community', id })).toBe('obsolete');
});

it('meldet Antworten auf Kommentare', async () => {
  await device(lea);
  await db.users.update({ where: { id: lea }, data: { locale: 'en' } });
  const { id: post_id, slug } = await post();
  const comment = (user_id: string, body: string, parent_id?: string) =>
    db.comments.create({ data: { creator_id, post_id, user_id, body, parent_id } });
  const { id } = await comment(mira, 'Morgen', (await comment(lea, 'Wann?')).id);
  expect(await send({ kind: 'comment_reply', id, user_id: lea })).toBe('sent');
  expect(sent[0]![1]).toEqual({
    title: 'Mira Vale replied to you',
    body: 'Morgen',
    path: `/c/mira/beitrag/${slug}#kommentare`,
    tag: `kommentar-${id}`,
  });
  await db.comments.update({ where: { id }, data: { deleted_at: new Date() } });
  expect(await send({ kind: 'comment_reply', id, user_id: lea })).toBe('obsolete');
});

it('meldet einen Stream einmal, ohne E-Mail-Zustimmung, und schweigt danach', async () => {
  await device(mira);
  const { endpoint } = await device(lea);
  await db.creator_features.create({ data: { creator_id, feature: 'stream_tools', enabled: true } });
  await db.users.update({ where: { id: lea }, data: { locale: 'de' } });
  const { id } = await db.integration_accounts.create({
    data: {
      creator_id,
      platform: 'twitch',
      external_id: '7',
      login: 'mira',
      title: 'Mira',
      chat_command: '!support',
      chat_text: 'x',
      live_started_at: new Date(Date.now() - 5 * 60_000),
      live_title: 'Wir malen',
    },
  });
  const jobs: PushJob[] = [];
  const mails: string[] = [];
  const run = () =>
    queueLiveNotices(
      db,
      async (ids) => mails.push(...ids),
      (creator) => queueLivePushes(db, creator, async (list) => jobs.push(...list)),
    );
  await run();
  await run();
  expect(mails).toEqual([]);
  expect(jobs).toEqual([{ kind: 'live', id: creator_id, user_id: lea }]);
  expect(await send(jobs[0]!)).toBe('sent');
  expect(sent).toEqual([
    [
      endpoint,
      {
        title: 'Mira Vale ist jetzt live',
        body: 'Wir malen · Twitch',
        path: '/c/mira',
        tag: `live-${creator_id}`,
      },
    ],
  ]);
  await turnOff(lea, 'live');
  expect(await send(jobs[0]!)).toBe('obsolete');
  await queueLivePushes(db, creator_id, async (list) => jobs.push(...list));
  expect(jobs).toHaveLength(1);
  await db.notification_prefs.deleteMany();
  await db.integration_accounts.update({ where: { id }, data: { live_started_at: null } });
  expect(await send(jobs[0]!)).toBe('obsolete');
});

it('meldet dem Creator den ersten ungesehenen Kommentar zu einem Beitrag', async () => {
  const { endpoint } = await device(mira);
  const { id: post_id, slug } = await post();
  const comment = async (body: string) => {
    const { id } = await db.comments.create({ data: { creator_id, post_id, user_id: lea, body } });
    return db.community_notices.create({
      data: { creator_id, user_id: mira, kind: 'post_comment', actor_user_id: lea, post_comment_id: id },
    });
  };
  const first = await comment('Wo ist das?');
  const second = await comment('Und wann?');
  const job = ({ id }: { id: string }) => ({ kind: 'post_comment' as const, id });
  expect(await send(job(first))).toBe('sent');
  expect(await send(job(second))).toBe('obsolete');
  expect(sent).toEqual([
    [
      endpoint,
      {
        title: 'Lea hat «Nachtfahrt» kommentiert',
        body: 'Wo ist das?',
        path: `/c/mira/beitrag/${slug}#kommentare`,
        tag: `kommentare-${post_id}`,
      },
    ],
  ]);
  await db.community_notices.update({ where: { id: first.id }, data: { read_at: new Date() } });
  await turnOff(mira, 'post_comment');
  expect(await send(job(second))).toBe('obsolete');
});

it('versendet neutrale Heft-Hinweise nur nach Einwilligung und prüft Rückzug und Geräteeinstellung erneut', async () => {
  const { queueFootballPushes } = await import('../src/push');
  const { endpoint } = await device(lea);
  await db.fm_studios.create({ data: { creator_id, enabled: true } });
  const { id: book_id } = await db.fm_books.create({
    data: { creator_id, slug: 'test', title: 'Torschützenkönig', mode: 'career', color: '#333333' },
  });
  const { lineage, id } = await db.fm_snapshots.create({
    data: {
      book_id,
      release_at: new Date(),
      season: '2027',
      game_day: new Date(),
      episode: 21,
      content: {},
      world: 'a',
      editorial: { headline: 'Saisonrekord' },
      digest: 'x',
    },
  });
  const where = { book_id_user_id: { book_id, user_id: lea } };
  await db.fm_readers.create({
    data: { book_id, user_id: lea, episode: 8, topics: ['edition', 'push', 'digest'] },
  });
  const notice = await db.fm_notices.create({
    data: { book_id, user_id: lea, event_key: 'edition-' + lineage, kind: 'edition' },
  });
  const jobs: PushJob[] = [];
  const enqueue = async (list: PushJob[]) => {
    jobs.push(...list);
  };
  await queueFootballPushes(db, enqueue);
  await queueFootballPushes(db, enqueue);
  expect(jobs).toEqual([{ kind: 'football', id: notice.id }]);
  expect(await send(jobs[0]!)).toBe('sent');
  expect(sent[0]).toMatchObject([endpoint, { path: '/mein-heft', tag: 'football-' + notice.id }]);
  expect(JSON.stringify(sent)).not.toMatch(/Saisonrekord|2027|Torschützenkönig/);
  await db.fm_readers.update({ where, data: { topics: ['edition'] } });
  expect(await send(jobs[0]!)).toBe('obsolete');
  await db.fm_readers.update({ where, data: { topics: ['edition', 'push'] } });
  await db.fm_snapshots.update({ where: { id }, data: { withdrawn_at: new Date() } });
  expect(await send(jobs[0]!)).toBe('obsolete');
  await db.fm_snapshots.update({ where: { id }, data: { withdrawn_at: null } });
  await turnOff(lea, 'new_post');
  expect(await send(jobs[0]!)).toBe('obsolete');
  expect(sent).toHaveLength(1);
});

it('liefert an iOS nur die Mitgliederseite aus und berücksichtigt Abmeldungen', async () => {
  const { id: member } = await db.users.create({ data: { email: 'ios@example.com' } });
  await db.follows.create({ data: { user_id: member, creator_id } });
  const talk = await db.conversations.create({ data: { creator_id, user_id: member } });
  for (const user of [mira, member]) {
    const deviceInfo = await device(user);
    await db.push_subscriptions.update({
      where: { endpoint: deviceInfo.endpoint },
      data: { endpoint: 'apns://api.push.apple.com/' + user.replaceAll('-', '') },
    });
  }
  for (const from_creator of [false, true]) {
    const message = await db.messages.create({
      data: {
        creator_id,
        conversation_id: talk.id,
        sender_user_id: from_creator ? mira : member,
        from_creator,
        body: 'Hallo',
      },
    });
    expect(await send({ kind: 'message', id: message.id })).toBe(from_creator ? 'sent' : 'obsolete');
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]?.[1].path).toBe('/postfach/' + talk.id);
  const item = await post();
  await db.sessions.updateMany({ where: { user_id: member }, data: { revoked_at: new Date() } });
  expect(await send({ kind: 'new_post', id: item.id, user_id: member })).toBe('obsolete');
});

it('stellt dem Mac Creator-Nachrichten zu und sperrt widerrufene Sitzungen', async () => {
  const { id: sender } = await db.users.create({ data: { email: 'mac-guest@example.com' } });
  await db.follows.create({ data: { user_id: sender, creator_id } });
  const talk = await db.conversations.create({ data: { creator_id, user_id: sender } });
  const info = await device(mira);
  const endpoint = 'apns://api.push.apple.com/mac/' + 'bd'.repeat(32);
  await db.push_subscriptions.update({ where: { endpoint: info.endpoint }, data: { endpoint } });
  const { id } = await db.messages.create({
    data: { creator_id, conversation_id: talk.id, sender_user_id: sender, from_creator: false, body: 'Test' },
  });
  expect(await send({ kind: 'message', id })).toBe('sent');
  expect(sent[0]?.[0]).toBe(endpoint);
  expect(sent[0]?.[1].path).toBe('/studio/postfach/' + talk.id);
  await db.sessions.updateMany({ where: { user_id: mira }, data: { revoked_at: new Date() } });
  expect(await send({ kind: 'message', id })).toBe('obsolete');
});
