import { randomUUID } from 'node:crypto';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { anonymizeAccount } from '@aera/db/deletion';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sendDeletionEmail } from '../src/deletion-email';
import type { Mail } from '../src/mailer';
import { exportPersonalData } from '../src/personal-data';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
const sent: Mail[] = [];
const { files, storage } = createMemoryStorage();
const deps = () => ({
  db,
  storage,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('schreibt die eigenen Daten in eine Datei, aber keine von anderen', async () => {
  const mira = await db.users.create({ data: { email: 'mira@example.com' } });
  const lea = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } });
  const creator = await db.creators.create({
    data: { owner_user_id: mira.id, handle: 'mira', name: 'Mira Vale', status: 'published' },
  });
  const post = await db.posts.create({
    data: { creator_id: creator.id, type: 'text', title: 'Nachtfahrt', slug: 'n', status: 'draft' },
  });
  await db.follows.create({ data: { creator_id: creator.id, user_id: lea.id } });
  const base = { creator_id: creator.id, post_id: post.id };
  await db.comments.create({ data: { ...base, user_id: lea.id, body: 'Mein Kommentar' } });
  await db.comments.create({ data: { ...base, user_id: mira.id, body: 'Fremder Kommentar' } });
  const forum = await db.forums.create({ data: { creator_id: creator.id, name: 'Küche', slug: 'k' } });
  const thread = { creator_id: creator.id, forum_id: forum.id, type: 'text' };
  await db.forum_threads.create({ data: { ...thread, user_id: lea.id, title: 'Mein Thema', slug: 'a' } });
  await db.forum_threads.create({ data: { ...thread, user_id: mira.id, title: 'Fremdes Thema', slug: 'b' } });
  const chat = await db.forums.create({
    data: { creator_id: creator.id, kind: 'chat', name: 'Allgemein', slug: 'allgemein' },
  });
  const place = { creator_id: creator.id, forum_id: chat.id };
  const { id: thread_id } = await db.forum_threads.create({
    data: { ...place, user_id: mira.id, type: 'chat', title: 'Allgemein', slug: 'chat' },
  });
  const messageId = randomUUID();
  await db.forum_comments.create({
    data: { ...place, id: messageId, thread_id, user_id: mira.id, path: [messageId], search_text: 'Hallo' },
  });
  for (const { id: user_id } of [lea, mira])
    await db.forum_reactions.create({
      data: { comment_id: messageId, user_id, emoji: user_id === lea.id ? '👍' : '🔥' },
    });
  await db.chat_reads.create({ data: { forum_id: chat.id, user_id: lea.id, read_at: new Date() } });
  await db.discord_accounts.create({ data: { user_id: lea.id, discord_user_id: '70001', name: 'lea' } });
  await db.discord_servers.create({
    data: {
      creator_id: creator.id,
      guild_id: '90001',
      name: 'Miras Runde',
      discord_members: { create: { user_id: lea.id, discord_user_id: '70001' } },
    },
  });
  const { id } = await db.export_jobs.create({ data: { requested_by: lea.id, kind: 'personal_data' } });

  expect(await exportPersonalData(deps(), { id })).toBe('ready');
  expect(await exportPersonalData(deps(), { id })).toBe('obsolete');
  const text = files.get(`exports/${id}.json`)!.toString();
  const content = JSON.parse(text);
  expect(content.konto).toMatchObject([{ email: 'lea@example.com', display_name: 'Lea' }]);
  expect(content.gefolgt).toMatchObject([{ creator: 'Mira Vale' }]);
  expect(content.kommentare).toMatchObject([{ body: 'Mein Kommentar', post: 'Nachtfahrt' }]);
  expect(content.forum_themen).toMatchObject([{ title: 'Mein Thema', forum: 'Küche' }]);
  expect(content.community_sperren).toEqual([]);
  expect(content.chat_reaktionen).toMatchObject([{ emoji: '👍' }]);
  expect(content.chat_gelesen).toHaveLength(1);
  expect(content.discord).toMatchObject([{ name: 'lea', kennung: '70001' }]);
  expect(content.discord_server).toMatchObject([{ creator: 'Mira Vale', server: 'Miras Runde' }]);
  expect(text).not.toContain('Fremdes Thema');
  expect(content.bestellungen).toEqual([]);
  expect(content.tarife).toEqual([]);
  expect(text).not.toContain('Fremder Kommentar');
  expect(text).not.toContain('mira@example.com');
  expect(sent.at(-1)).toMatchObject({ to: 'lea@example.com', subject: 'Deine Daten sind bereit' });
  expect(await db.export_jobs.findUnique({ where: { id } })).toMatchObject({ status: 'ready' });
});

it('trennt Heftdaten im Export und entfernt bei Kontolöschung auch vorgemerkte Zitate', async () => {
  const { id: owner } = await db.users.create({ data: { email: 'redaktion@example.test' } });
  const { id: fan } = await db.users.create({ data: { email: 'fan@example.test' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: owner, handle: 'stadion', name: 'Im Stadion', status: 'published' },
  });
  await db.fm_studios.create({
    data: { creator_id, enabled: true, token_hash: Buffer.from('studio-secret') },
  });
  const { id: book_id } = await db.fm_books.create({
    data: { creator_id, title: 'Heft', slug: 'heft', color: '#144223', mode: 'career' },
  });
  const { id: snapshot_id, lineage } = await db.fm_snapshots.create({
    data: {
      book_id,
      digest: 'test',
      world: 'eins',
      episode: 8,
      season: '2027',
      game_day: new Date(),
      content: { title: 'Geheimer Entwurf' },
      editorial: {},
    },
  });
  const closes_at = new Date(Date.now() + 86_400_000);
  const { id: round_id } = await db.fm_rounds.create({
    data: { book_id, snapshot_id, kind: 'scouts', rules: {}, closes_at },
  });
  const { id: sponsor } = await db.fm_rounds.create({
    data: { book_id, snapshot_id, kind: 'sponsor', rules: {}, closes_at },
  });
  for (const user_id of [fan, owner]) {
    const reader = { user_id, book_id, episode: user_id === fan ? 8 : 21 };
    const quote = user_id === fan ? 'Mein Tipp' : 'Fremder Tipp';
    await db.fm_readers.create({ data: { ...reader, favorite: true, topics: ['results'] } });
    await db.fm_stickers.create({
      data: { user_id, book_id, lineage, club: 'FC', season: '2027', player: user_id === fan ? 'p1' : 'p2' },
    });
    await db.fm_previews.create({ data: reader });
    await db.fm_private.create({
      data: { user_id, content: { name: user_id === fan ? 'Mein Paket' : 'Anderes Paket' } },
    });
    await db.fm_notices.create({ data: { user_id, book_id, kind: 'results', event_key: 'runde' } });
    await db.fm_eligible.create({ data: { user_id, round_id } });
    await db.fm_seats.create({
      data: {
        user_id,
        round_id: sponsor,
        player: user_id === fan ? 'p1' : 'p2',
        slot: 1,
        status: 'active',
        until_at: closes_at,
      },
    });
    const { id: entry_id } = await db.fm_entries.create({
      data: { user_id, book_id, snapshot_id, round_id, kind: 'answer', body: { quote }, approval: true },
    });
    await db.fm_stream.create({
      data: { creator_id, snapshot_id, entry_id, event_key: entry_id, payload: { quote } },
    });
  }
  const { id } = await db.export_jobs.create({ data: { requested_by: fan, kind: 'personal_data' } });
  expect(await exportPersonalData(deps(), { id })).toBe('ready');
  const text = files.get(`exports/${id}.json`)!.toString();
  expect(JSON.parse(text)).toMatchObject({
    sammelkarten: [{ book_id, club: 'FC', season: '2027', player: 'p1', lineage }],
    vereinshefte: [{ book_id, episode: 8, favorite: true, topics: ['results'] }],
    heftvorschauen: [{ book_id, episode: 8 }],
    heftmeldungen: [{ book_id, kind: 'results' }],
    mein_heft: [{ content: { name: 'Mein Paket' } }],
    vereinsbeitraege: [{ body: { quote: 'Mein Tipp' } }],
    patenschaften: [{ player: 'p1' }],
  });
  expect(text).not.toMatch(/Fremder Tipp|Anderes Paket|Geheimer Entwurf|studio-secret/);
  await db.$transaction((tx) => anonymizeAccount(tx, fan));
  for (const user_id of [fan, owner]) {
    const where = { user_id };
    const counts = await Promise.all([
      db.fm_stickers.count({ where }),
      db.fm_readers.count({ where }),
      db.fm_previews.count({ where }),
      db.fm_private.count({ where }),
      db.fm_notices.count({ where }),
      db.fm_eligible.count({ where }),
      db.fm_entries.count({ where }),
      db.fm_seats.count({ where }),
    ]);
    expect(counts).toEqual(Array(counts.length).fill(user_id === fan ? 0 : 1));
  }
  expect(await db.fm_stream.findMany({ where: { creator_id } })).toMatchObject([
    { payload: { quote: 'Fremder Tipp' } },
  ]);
  expect(await db.fm_snapshots.count({ where: { book_id } })).toBe(1);
});

it('bestätigt den Antrag auf Löschung mit dem Datum', async () => {
  const user = await db.users.create({ data: { email: 'tom@example.com' } });
  const { id } = await db.deletion_requests.create({
    data: { user_id: user.id, execute_at: new Date(Date.now() + 14 * 86_400_000) },
  });
  expect(await sendDeletionEmail(deps(), { id })).toBe('sent');
  expect(sent.at(-1)!.text).toMatch(/Am \d+\. \S+ \d{4} löschen wir dein Konto/);
  await db.deletion_requests.update({ where: { id }, data: { status: 'canceled' } });
  expect(await sendDeletionEmail(deps(), { id })).toBe('obsolete');
  await db.deletion_requests.update({ where: { id }, data: { status: 'scheduled', by_staff: true } });
  expect(await sendDeletionEmail(deps(), { id })).toBe('sent');
  expect(sent.at(-1)!.text).toMatch(/Das Team von Ovateo löscht dein Konto am \d+/);
});

it('exportiert im Marktplatz nur eigene Beiträge und entfernt private Verläufe bei der Kontolöschung', async () => {
  const owner = await db.users.create({ data: { email: 'studio-markt@example.test' } });
  const buyer = await db.users.create({ data: { email: 'marke@example.test' } });
  const c = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'markt-studio', name: 'Studio', status: 'published' },
  });
  const campaign = await db.brand_campaigns.create({
    data: {
      user_id: buyer.id,
      brand: 'Lago',
      title: 'Frühling',
      field: 'video',
      brief: 'Briefing für Lago',
      deliverables: 'Film',
      rights: 'Web',
      currency: 'CHF',
      budget: 50000,
      deadline: new Date(),
      state: 'open',
    },
  });
  const p = await db.brand_proposals.create({
    data: {
      creator_id: c.id,
      campaign_id: campaign.id,
      package_id: randomUUID(),
      package_title: 'Video',
      amount: 40000,
      days: 7,
      pitch: 'Idee des Creators',
      state: 'shortlisted',
    },
  });
  await db.brand_notes.createMany({
    data: [
      { proposal_id: p.id, from_brand: true, body: 'Frage der Marke' },
      { proposal_id: p.id, from_brand: false, body: 'Antwort des Creators' },
    ],
  });
  const download = async (requested_by: string) => {
    const { id } = await db.export_jobs.create({ data: { requested_by, kind: 'personal_data' } });
    expect(await exportPersonalData(deps(), { id })).toBe('ready');
    return files.get(`exports/${id}.json`)!.toString();
  };
  const brand = await download(buyer.id);
  expect(brand).toContain('Frage der Marke');
  expect(brand).not.toMatch(/Antwort des Creators|Idee des Creators/);
  const creator = await download(owner.id);
  expect(creator).toContain('Antwort des Creators');
  expect(creator).toContain('Idee des Creators');
  expect(creator).not.toContain('Frage der Marke');
  await db.$transaction((tx) => anonymizeAccount(tx, owner.id));
  expect(await db.brand_notes.count({ where: { proposal_id: p.id } })).toBe(0);
  expect(await db.brand_proposals.count({ where: { id: p.id } })).toBe(0);
  await db.$transaction((tx) => anonymizeAccount(tx, buyer.id));
  expect(await db.brand_campaigns.count({ where: { id: campaign.id } })).toBe(0);
}, 30000);

it('exportiert nur die eigene Pilot-Teilnahme und entfernt beim Löschen auch alle Gesprächsnotizen', async () => {
  const owner = await db.users.create({ data: { email: 'pilot-owner@example.com' } });
  const other = await db.users.create({ data: { email: 'pilot-other@example.com' } });
  const page = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'pilotowner', name: 'Pilot' },
  });
  const pilot = await db.creator_pilot.create({
    data: {
      creator_id: page.id,
      live: false,
      slot: 1,
      enrolled_at: new Date(),
      pilot_checkins: { create: { note: 'Interne Gesprächsnotiz' } },
    },
  });
  const download = async (requested_by: string) => {
    const { id } = await db.export_jobs.create({ data: { requested_by, kind: 'personal_data' } });
    expect(await exportPersonalData(deps(), { id })).toBe('ready');
    const text = files.get(`exports/${id}.json`)!.toString();
    expect(text).not.toContain('Interne Gesprächsnotiz');
    return JSON.parse(text).startbegleitung;
  };
  expect(await download(owner.id)).toMatchObject([{ live: false, enrolled_at: expect.any(String) }]);
  expect(await download(other.id)).toEqual([]);
  await db.$transaction((tx) => anonymizeAccount(tx, owner.id));
  expect(await db.creator_pilot.count({ where: { id: pilot.id } })).toBe(0);
  expect(await db.pilot_checkins.count({ where: { pilot_id: pilot.id } })).toBe(0);
}, 30000);
