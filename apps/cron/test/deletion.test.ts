import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createChannels } from '@aera/core/integrations';
import { createMemoryStorage } from '@aera/core/testing';
import { createDiscord } from '@aera/core/discord';
import { createFakeDiscord } from '@aera/core/testing-discord';
import { createFakePlatforms } from '@aera/core/testing-channels';
import { createApple } from '@aera/core/apple';
import { createDb, type Db } from '@aera/db';
import { sealedTokens } from '@aera/db/channels';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteAccounts } from '../src/deletion';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
const { files, storage } = createMemoryStorage();
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

const page = async (name: string) => {
  const owner = await db.users.create({ data: { email: `${name}@example.com`, display_name: name } });
  const creator = await db.creators.create({
    data: { owner_user_id: owner.id, handle: name, name, status: 'published' },
  });
  const post = await db.posts.create({
    data: {
      creator_id: creator.id,
      type: 'text',
      title: 'Hallo',
      slug: 'hallo',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'public' } },
      post_blocks: { create: { kind: 'paragraph', content: { text: 'Text' }, position: 0 } },
    },
  });
  return { owner, creator, post };
};
const request = (user_id: string, hours: number) =>
  db.deletion_requests.create({
    data: { user_id, execute_at: new Date(Date.now() + hours * 3_600_000) },
  });

it('anonymisiert fällige Konten und lässt Bestellungen stehen', async () => {
  const { creator, post } = await page('mira');
  const lea = await db.users.create({
    data: { email: 'lea@example.com', display_name: 'Lea', birth_date: new Date('1996-03-14') },
  });
  const user_id = lea.id;
  const later = await db.users.create({ data: { email: 'spaeter@example.com' } });
  await db.follows.create({ data: { creator_id: creator.id, user_id } });
  const base = { creator_id: creator.id, post_id: post.id, user_id };
  await db.reactions.create({ data: { ...base, emoji: '❤️' } });
  const { id: comment } = await db.comments.create({ data: { ...base, body: 'Geheim' } });
  await db.email_messages.create({ data: { user_id, to_email: lea.email!, kind: 'sign_in' } });
  const order = await db.orders.create({
    data: { creator_id: creator.id, user_id, currency: 'CHF', total_minor: 500, status: 'paid' },
  });
  const payment = await db.payments.create({
    data: {
      creator_id: creator.id,
      user_id,
      order_id: order.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 500,
      item_name: 'Trinkgeld',
    },
  });
  await db.alert_events.create({
    data: {
      creator_id: creator.id,
      event: 'tip',
      payment_id: payment.id,
      display_name: 'Lea',
      message: 'Weiter so!',
    },
  });
  await db.reports.create({
    data: {
      reporter_user_id: user_id,
      reporter_email: lea.email,
      target_type: 'post',
      target_id: post.id,
      category: 'copyright',
      copyright_claim: { rights_holder: 'Lea', work_description: 'Foto', signature: 'Lea' },
      due_at: new Date(),
    },
  });
  files.set('exports/lea.json', Buffer.from('{}'));
  await db.export_jobs.create({
    data: { requested_by: user_id, kind: 'personal_data', status: 'ready', storage_key: 'exports/lea.json' },
  });
  const forum = await db.forums.create({
    data: { creator_id: creator.id, name: 'Küche', slug: 'kueche' },
  });
  const inForum = { creator_id: creator.id, forum_id: forum.id };
  const link = { type: 'link', title: 'Geheim', slug: 'geheim', link_url: 'https://geheim.example' };
  const mine = await db.forum_threads.create({ data: { ...inForum, ...link, user_id } });
  const other = await db.forum_threads.create({
    data: { ...inForum, user_id: later.id, type: 'text', title: 'Bleibt', slug: 'bleibt' },
  });
  const blocks = [{ kind: 'paragraph', content: { text: 'Geheim' } }];
  const comment_id = randomUUID();
  const answer = await db.forum_comments.create({
    data: {
      ...inForum,
      id: comment_id,
      path: [comment_id],
      thread_id: other.id,
      user_id,
      blocks,
      search_text: 'Geheim',
    },
  });
  await db.forum_members.create({ data: { ...inForum, user_id } });
  await db.forum_votes.create({
    data: { creator_id: creator.id, user_id, thread_id: other.id, value: 1 },
  });
  await db.$executeRaw`select forum_recount_votes(${user_id}::uuid)`;
  expect(await db.forum_threads.findUnique({ where: { id: other.id } })).toMatchObject({ ups: 1 });
  await request(user_id, -1);
  await request(later.id, 24);

  expect(await deleteAccounts(db, storage)).toEqual({ deleted: 1, blocked: 0 });
  expect(await deleteAccounts(db, storage)).toEqual({ deleted: 0, blocked: 0 });
  expect(await db.users.findUnique({ where: { id: user_id } })).toMatchObject({
    email: null,
    display_name: null,
    birth_date: null,
    status: 'deleted',
  });
  expect(await db.comments.findUnique({ where: { id: comment } })).toMatchObject({ body: '' });
  expect(await db.forum_threads.findUnique({ where: { id: mine.id } })).toMatchObject({
    title: '',
    link_url: null,
    deleted_at: expect.any(Date),
  });
  expect(await db.forum_comments.findUnique({ where: { id: answer.id } })).toMatchObject({
    blocks: [],
    search_text: '',
  });
  expect(await db.forum_threads.findUnique({ where: { id: other.id } })).toMatchObject({
    title: 'Bleibt',
    ups: 0,
  });
  expect(await db.forum_votes.count({ where: { user_id } })).toBe(0);
  expect(await db.forum_members.count({ where: { user_id } })).toBe(0);
  expect(await db.follows.count({ where: { user_id } })).toBe(0);
  expect(await db.reactions.count({ where: { user_id } })).toBe(0);
  expect(await db.email_messages.count({ where: { user_id } })).toBe(0);
  expect(await db.orders.count({ where: { id: order.id, user_id } })).toBe(1);
  expect(await db.alert_events.findFirst()).toMatchObject({ display_name: '', message: null });
  expect(await db.reports.findFirst()).toMatchObject({
    reporter_email: null,
    copyright_claim: { rights_holder: '', work_description: 'Foto', signature: '' },
  });
  expect(files.size).toBe(0);
  // Dieselbe Adresse kann neu anfangen.
  await db.users.create({ data: { email: 'lea@example.com' } });
  expect((await db.users.findUnique({ where: { id: later.id } }))!.status).toBe('active');
});

it('wartet, bis alles Geld ausbezahlt ist', async () => {
  const { owner, creator } = await page('ida');
  const buyer = await db.users.create({ data: { email: 'kauf@example.com' } });
  const order = await db.orders.create({
    data: {
      creator_id: creator.id,
      user_id: buyer.id,
      currency: 'CHF',
      total_minor: 500,
      status: 'paid',
      paid_at: new Date(),
    },
  });
  const { id: payment_id } = await db.payments.create({
    data: {
      creator_id: creator.id,
      user_id: buyer.id,
      order_id: order.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 500,
      creator_net_minor: 450,
    },
  });
  const transfer = await db.transfers.create({
    data: { creator_id: creator.id, payment_id, kind: 'sale', currency: 'CHF', amount_minor: 450 },
  });
  await request(owner.id, -1);
  const { storage } = createMemoryStorage();
  expect(await deleteAccounts(db, storage)).toEqual({ deleted: 0, blocked: 1 });
  await db.transfers.update({
    where: { id: transfer.id },
    data: { status: 'sent', stripe_transfer_id: 'tr_1' },
  });
  expect(await deleteAccounts(db, storage)).toEqual({ deleted: 1, blocked: 0 });
  expect(await db.payments.count({ where: { id: payment_id } })).toBe(1);
});

it('löscht die eigene Seite mit, aber nicht mit laufenden Mitgliedschaften', async () => {
  const { owner, creator, post } = await page('noa');
  files.set('bild', Buffer.from('x'));
  await db.media_assets.create({
    data: {
      creator_id: creator.id,
      uploaded_by: owner.id,
      kind: 'file',
      purpose: 'content',
      status: 'ready',
      storage_key: 'bild',
      file_name: 'noa.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1,
    },
  });
  const film = randomUUID();
  for (const name of ['clip-15.mp4', 'de.vtt', 'master.m3u8', 'high.m3u8', 'high.mp4', 'low.m3u8', 'low.mp4'])
    files.set(`videos/${film}/${name}`, Buffer.from('x'));
  await db.media_assets.create({
    data: {
      id: film,
      creator_id: creator.id,
      uploaded_by: owner.id,
      kind: 'video',
      purpose: 'content',
      status: 'ready',
      storage_key: `videos/${film}/high.mp4`,
      file_name: 'noa.mp4',
      mime_type: 'video/mp4',
      size_bytes: 1,
      media_captions: { create: { language: 'de', label: 'Deutsch', storage_key: `videos/${film}/de.vtt` } },
      media_variants: {
        create: { kind: 'preview_clip', storage_key: `videos/${film}/clip-15.mp4`, mime_type: 'video/mp4' },
      },
    },
  });
  files.set('highlights/clip.mp4', Buffer.from('x'));
  const clip = { position: 1, title: 'Noa erzählt', starts_at_ms: 0, ends_at_ms: 9000 };
  await db.highlight_runs.create({
    data: {
      ...{ creator_id: creator.id, media_id: film, source_ms: 60_000 },
      highlight_clips: {
        create: { ...clip, creator_id: creator.id, storage_key: 'highlights/clip.mp4' },
      },
    },
  });
  await db.pages.create({
    data: {
      creator_id: creator.id,
      kind: 'home',
      seo_title: 'Noa',
      page_sections: { create: { kind: 'about', position: 0, content: { text: 'Ich bin Noa' } } },
    },
  });
  await db.custom_domains.create({
    data: { creator_id: creator.id, hostname: 'noa.example', verification_token: 'x', status: 'active' },
  });
  await db.imports.create({
    data: {
      creator_id: creator.id,
      source: 'patreon_csv',
      import_members: { create: { email: 'mitglied@example.com' } },
    },
  });
  const { owner: busy, creator: full } = await page('tim');
  for (const [creator_id, email] of [
    [creator.id, 'jemand@example.com'],
    [full.id, 'jemand@example.com'],
  ] as const)
    await db.link_requests.create({ data: { creator_id, form_title: 'Booking', name: 'Jemand', email } });
  const list = await db.imports.create({
    data: {
      creator_id: full.id,
      source: 'patreon_csv',
      import_members: {
        create: [{ email: 'noa@example.com' }, { email: 'bleibt@example.com' }],
      },
    },
  });
  const fan = await db.users.create({ data: { email: 'fan@example.com' } });
  const tier = await db.tiers.create({ data: { creator_id: full.id, name: 'Stufe', rank: 1 } });
  const price = await db.prices.create({
    data: {
      creator_id: full.id,
      tier_id: tier.id,
      currency: 'CHF',
      amount_minor: 800,
      billing_interval: 'month',
    },
  });
  await db.subscriptions.create({
    data: {
      creator_id: full.id,
      user_id: fan.id,
      tier_id: tier.id,
      price_id: price.id,
      currency: 'CHF',
      status: 'active',
      stripe_subscription_id: 'sub_1',
    },
  });
  await request(owner.id, -1);
  await request(busy.id, -1);
  expect(await deleteAccounts(db, storage)).toEqual({ deleted: 1, blocked: 1 });
  expect([...files.keys()].filter((key) => key.startsWith('videos/'))).toEqual([]);
  const gone = await db.creators.findUniqueOrThrow({ where: { id: creator.id } });
  expect(gone).toMatchObject({ name: 'Gelöschte Seite', status: 'deleted' });
  expect(gone.handle).toMatch(/^geloescht-/);
  expect(await db.imports.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await db.import_members.findMany({ select: { import_id: true, email: true } })).toEqual([
    { import_id: list.id, email: 'bleibt@example.com' },
  ]);
  expect(await db.highlight_clips.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await db.custom_domains.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await db.link_requests.findMany({ select: { creator_id: true } })).toEqual([
    { creator_id: full.id },
  ]);
  expect((await db.posts.findUniqueOrThrow({ where: { id: post.id } })).deleted_at).not.toBeNull();
  expect(await db.post_blocks.count({ where: { post_id: post.id } })).toBe(0);
  expect(await db.page_sections.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await db.pages.count({ where: { creator_id: creator.id, seo_title: { not: null } } })).toBe(0);
  expect(files.size).toBe(0);
  expect((await db.users.findUniqueOrThrow({ where: { id: busy.id } })).status).toBe('active');
});

it('widerruft den Zugang bei Apple und wartet höchstens drei Tage darauf', async () => {
  const tokens: (string | null)[] = [];
  let status = 500;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    tokens.push(new URLSearchParams(body).get('token'));
    res.writeHead(status).end();
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const apple = createApple(
    {
      APPLE_CLIENT_ID: 'app',
      APPLE_TEAM_ID: 'team',
      APPLE_KEY_ID: 'key',
      APPLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    },
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/revoke`,
  )!;
  const person = async (name: string, hours: number) => {
    const { id } = await db.users.create({ data: { email: `${name}@icloud.com` } });
    await db.oauth_accounts.create({
      data: {
        user_id: id,
        provider: 'apple',
        subject: name,
        refresh_token_encrypted: apple.seal(name, `token-${name}`),
      },
    });
    await request(id, hours);
  };
  try {
    await person('nora', -1);
    expect(await deleteAccounts(db, storage, apple)).toMatchObject({ deleted: 0 });
    expect(await db.oauth_accounts.count({ where: { subject: 'nora' } })).toBe(1);
    status = 200;
    expect(await deleteAccounts(db, storage, apple)).toMatchObject({ deleted: 1 });
    expect(await db.oauth_accounts.count({ where: { subject: 'nora' } })).toBe(0);
    status = 500;
    await person('otto', -80);
    expect(await deleteAccounts(db, storage, apple)).toMatchObject({ deleted: 1 });
    expect(tokens).toEqual(['token-nora', 'token-nora', 'token-otto']);
  } finally {
    server.close();
  }
});

it('gibt den Zugang zu verknüpften Kanälen zurück und löscht sie', async () => {
  const fake = createFakePlatforms();
  const channels = createChannels(
    { WEB_ORIGIN: '', KICK_CLIENT_ID: 'kick-id', KICK_CLIENT_SECRET: 'kick-geheim' },
    fake.fetch,
  );
  const { owner, creator } = await page('streamt');
  const account = { platform: 'kick', external_id: '100' };
  await db.integration_accounts.create({
    data: {
      ...account,
      creator_id: creator.id,
      login: 'mira',
      title: 'Mira',
      chat_command: '!support',
      chat_text: 'x',
      ...sealedTokens(channels.kick!, account, {
        access: 'zugang',
        refresh: 'erneuern',
        expiresAt: null,
        scopes: [],
      }),
    },
  });
  await db.alert_events.create({
    data: { creator_id: creator.id, event: 'channel_follow', platform: 'kick', display_name: 'Noa' },
  });
  await request(owner.id, -1);
  expect(await deleteAccounts(db, storage, null, channels)).toMatchObject({ deleted: 1 });
  expect(fake.state.revoked).toEqual(['erneuern', 'zugang']);
  expect(await db.integration_accounts.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await db.alert_events.count({ where: { creator_id: creator.id } })).toBe(0);
});

it('verlässt den Server bei Discord und vergisst, wer dort war', async () => {
  const fake = createFakeDiscord();
  const values = { DISCORD_CLIENT_ID: 'id', DISCORD_CLIENT_SECRET: 'geheim', DISCORD_BOT_TOKEN: 'bot' };
  const discord = createDiscord({ WEB_ORIGIN: '', ...values }, fake.fetch);
  const { owner, creator } = await page('discord');
  const fan = await db.users.create({ data: { email: 'discord-fan@example.com' } });
  const { id: discord_user_id } = fake.state.person;
  await db.discord_accounts.create({ data: { user_id: fan.id, discord_user_id, name: 'lea' } });
  await db.discord_servers.create({
    data: {
      creator_id: creator.id,
      guild_id: fake.state.server.id,
      name: 'Runde',
      discord_members: { create: { user_id: fan.id, discord_user_id, role_ids: ['10003'] } },
    },
  });
  // Bis der Worker die Rolle weggenommen hat, bleibt nur die Kennung bei Discord.
  await request(fan.id, -1);
  expect(await deleteAccounts(db, storage, null, {}, discord)).toMatchObject({ deleted: 1 });
  expect(await db.discord_accounts.count()).toBe(0);
  expect(await db.discord_members.findMany()).toMatchObject([{ user_id: null, role_ids: ['10003'] }]);
  await request(owner.id, -1);
  expect(await deleteAccounts(db, storage, null, {}, discord)).toMatchObject({ deleted: 1 });
  expect(fake.state.left).toEqual([fake.state.server.id]);
  expect(await db.discord_servers.count()).toBe(0);
  expect(await db.discord_members.count()).toBe(0);
});

it('lässt stehen, was ein Teammitglied für die Seite schrieb, bis die Seite selbst geht', async () => {
  const { owner, creator, post } = await page('team');
  const [helper, fan] = await Promise.all(
    ['hilfe@example.com', 'teamfan@example.com'].map((email) => db.users.create({ data: { email } })),
  );
  await db.creator_members.create({
    data: {
      creator_id: creator.id,
      email: 'hilfe@example.com',
      user_id: helper!.id,
      accepted_at: new Date(),
      roles: ['moderation', 'inbox'],
      invited_by: owner.id,
    },
  });
  const comment = await db.comments.create({
    data: {
      creator_id: creator.id,
      post_id: post.id,
      user_id: helper!.id,
      body: 'Danke für deine Frage',
      by_team: true,
    },
  });
  const talk = await db.conversations.create({ data: { creator_id: creator.id, user_id: fan!.id } });
  const message = await db.messages.create({
    data: {
      creator_id: creator.id,
      conversation_id: talk.id,
      sender_user_id: helper!.id,
      from_creator: true,
      body: 'Gern geschehen',
    },
  });
  const bodies = async () => [
    (await db.comments.findUniqueOrThrow({ where: { id: comment.id } })).body,
    (await db.messages.findUniqueOrThrow({ where: { id: message.id } })).body,
  ];

  await request(helper!.id, -1);
  expect(await deleteAccounts(db, storage)).toMatchObject({ deleted: 1 });
  expect(await db.creator_members.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await bodies()).toEqual(['Danke für deine Frage', 'Gern geschehen']);

  await db.creator_members.create({
    data: { creator_id: creator.id, email: 'neu@example.com', roles: ['inbox'], invited_by: owner.id },
  });
  await request(owner.id, -1);
  expect(await deleteAccounts(db, storage)).toMatchObject({ deleted: 1 });
  expect(await db.creator_members.count({ where: { creator_id: creator.id } })).toBe(0);
  expect(await bodies()).toEqual(['', null]);
});
