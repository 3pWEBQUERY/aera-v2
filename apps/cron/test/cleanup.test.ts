import { randomUUID } from 'node:crypto';
import { createMemoryStorage } from '@aera/core/testing';
import { createToken, hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  cleanUpActivity,
  cleanUpAvatars,
  cleanUpFiles,
  cleanUpLogins,
  cleanUpRequests,
  cleanUpUploads,
  cleanUpVideos,
  endBans,
  cleanUpWaitlists,
  expireCopies,
  expireExports,
  purgeComments,
  purgeForums,
  purgePosts,
} from '../src/cleanup';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('löscht nur, was lange genug abgelaufen ist', async () => {
  const days = (n: number) => new Date(Date.now() + n * 24 * 3600 * 1000);
  const user = await db.users.create({ data: { email: 'a@example.com' } });
  const session = (label: string, expires_at: Date, revoked_at?: Date) =>
    db.sessions.create({
      data: {
        user_id: user.id,
        token_hash: hashToken(createToken()),
        user_agent: label,
        expires_at,
        revoked_at,
      },
    });
  await session('aktiv', days(10));
  await session('eben beendet', days(10), days(-1));
  await session('lange beendet', days(10), days(-31));
  await session('lange abgelaufen', days(-31));
  const link = (email: string, expires_at: Date) =>
    db.login_tokens.create({
      data: { email, token_hash: hashToken(createToken()), purpose: 'sign_in', expires_at },
    });
  await link('gueltig@example.com', days(0.01));
  await link('alt@example.com', days(-2));

  expect(await cleanUpLogins(db)).toEqual({ links: 1, sessions: 2 });
  const left = await db.sessions.findMany({ orderBy: { user_agent: 'asc' } });
  expect(left.map((s) => s.user_agent)).toEqual(['aktiv', 'eben beendet']);
});

it('räumt liegen gebliebene Uploads auf', async () => {
  const { files, storage } = createMemoryStorage();
  const user = await db.users.create({ data: { email: 'b@example.com' } });
  const add = async (key: string, status: string, hours: number) => {
    files.set(key, Buffer.from('x'));
    await db.media_assets.create({
      data: {
        uploaded_by: user.id,
        kind: 'image',
        purpose: 'public_image',
        status,
        storage_key: key,
        file_name: key,
        mime_type: 'image/png',
        size_bytes: 1,
        created_at: new Date(Date.now() - hours * 3600 * 1000),
      },
    });
  };
  await add('alt', 'awaiting_upload', 25);
  await add('unlesbar', 'failed', 25);
  await add('neu', 'awaiting_upload', 1);
  await add('in Arbeit', 'processing', 25);
  expect(await cleanUpUploads(db, storage)).toEqual({ uploads: 2 });
  expect([...files.keys()]).toEqual(['neu', 'in Arbeit']);
  expect(await db.media_assets.count()).toBe(2);
});

it('entfernt abgelaufene Exporte', async () => {
  const { files, storage } = createMemoryStorage();
  const user = await db.users.create({ data: { email: 'c@example.com' } });
  const add = async (key: string, days: number) => {
    files.set(key, Buffer.from('x'));
    const expires_at = new Date(Date.now() + days * 24 * 3600 * 1000);
    await db.export_jobs.create({
      data: { requested_by: user.id, kind: 'personal_data', status: 'ready', storage_key: key, expires_at },
    });
  };
  await add('alt', -1);
  await add('neu', 1);
  expect(await expireExports(db, storage)).toEqual({ exports: 1 });
  expect([...files.keys()]).toEqual(['neu']);
  expect(await db.export_jobs.findFirst({ where: { status: 'expired' } })).toMatchObject({
    storage_key: null,
  });
});

it('gibt den Platz von Videos frei, die niemand mehr zeigt', async () => {
  const { files, storage } = createMemoryStorage();
  const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
  const user = await db.users.create({ data: { email: 'd@example.com' } });
  const creator = await db.creators.create({ data: { owner_user_id: user.id, handle: 'video', name: 'V' } });
  const add = async (name: string, age: number, post?: { deleted_at: Date | null }, sent = false) => {
    const id = randomUUID();
    const storage_key = `videos/${id}/high.mp4`;
    for (const key of [
      storage_key,
      `videos/${id}/master.m3u8`,
      `videos/${id}/de.vtt`,
      `images/${id}/display.webp`,
    ])
      files.set(key, Buffer.from(name));
    await db.media_assets.create({
      data: {
        id,
        creator_id: creator.id,
        uploaded_by: user.id,
        kind: 'video',
        purpose: 'content',
        status: 'ready',
        storage_key,
        file_name: name,
        mime_type: 'video/mp4',
        size_bytes: 1,
        created_at: day(age),
        media_captions: { create: { language: 'de', label: 'Deutsch', storage_key: `videos/${id}/de.vtt` } },
        media_variants: {
          create: { kind: 'display', storage_key: `images/${id}/display.webp`, mime_type: 'image/webp' },
        },
      },
    });
    if (sent) {
      const talk = await db.conversations.create({ data: { creator_id: creator.id, user_id: user.id } });
      await db.messages.create({
        data: {
          creator_id: creator.id,
          conversation_id: talk.id,
          sender_user_id: user.id,
          from_creator: true,
          message_attachments: { create: { media_id: id, position: 0 } },
        },
      });
    }
    if (post) {
      const { id: post_id } = await db.posts.create({
        data: { creator_id: creator.id, type: 'video', title: name, slug: name, ...post },
      });
      await db.post_media.create({
        data: { creator_id: creator.id, post_id, media_id: id, position: 0, is_locked: false },
      });
    }
  };
  await add('entfernt', 8);
  await add('in-nachricht', 90, undefined, true);
  await add('eben-geladen', 1);
  await add('mit-highlights', 90);
  await add('ohne-highlights', 90);
  for (const [file_name, deleted_at] of [
    ['mit-highlights', null],
    ['ohne-highlights', day(1)],
  ] as const) {
    const media = await db.media_assets.findFirstOrThrow({ where: { file_name } });
    await db.highlight_runs.create({
      data: { creator_id: creator.id, media_id: media.id, source_ms: 60_000, deleted_at },
    });
  }
  await add('sichtbar', 90, { deleted_at: null });
  await add('im-papierkorb', 90, { deleted_at: day(5) });
  await add('endgueltig-weg', 90, { deleted_at: day(40) });
  await add('gemeldetes-video', 90, { deleted_at: day(40) });
  const post = await db.posts.findFirstOrThrow({ where: { slug: 'gemeldetes-video' } });
  const report = await db.reports.create({
    data: {
      target_type: 'post',
      target_id: post.id,
      category: 'spam',
      reporter_email: 'fan@example.com',
      due_at: new Date(),
    },
  });
  await purgePosts(db);
  expect(await cleanUpVideos(db, storage)).toEqual({ videos: 3 });
  expect(new Set([...files.values()].map(String))).toEqual(
    new Set([
      'in-nachricht',
      'mit-highlights',
      'eben-geladen',
      'sichtbar',
      'im-papierkorb',
      'gemeldetes-video',
    ]),
  );
  expect(await cleanUpVideos(db, storage)).toEqual({ videos: 0 });

  await db.reports.update({ where: { id: report.id }, data: { status: 'dismissed' } });
  await purgePosts(db);
  expect(await cleanUpVideos(db, storage)).toEqual({ videos: 1 });
  expect([...files.values()].map(String)).not.toContain('gemeldetes-video');

  // Ein gescheitertes Video bleibt, bis die wartende Nachricht verworfen ist.
  await db.media_assets.updateMany({ where: { file_name: 'in-nachricht' }, data: { status: 'failed' } });
  expect(await cleanUpUploads(db, storage)).toEqual({ uploads: 0 });
  await db.message_attachments.deleteMany();
  expect(await cleanUpUploads(db, storage)).toEqual({ uploads: 1 });
});

it('löscht Anfragen aus Kontaktformularen nach einem Jahr', async () => {
  const owner = await db.users.create({ data: { email: 'formular@example.com' } });
  const creator = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'formular', name: 'Formular' },
  });
  for (const [name, days] of [
    ['alt', 366],
    ['neu', 364],
  ] as const)
    await db.link_requests.create({
      data: {
        creator_id: creator.id,
        form_title: 'Booking',
        name,
        email: 'lea@example.com',
        created_at: new Date(Date.now() - days * 24 * 3600 * 1000),
      },
    });
  for (const days of [366, 364]) {
    const starts_at = new Date(Date.now() - days * 24 * 3600 * 1000);
    await db.link_bookings.create({
      data: {
        creator_id: creator.id,
        title: 'Gespräch',
        name: 'Lea',
        email: 'lea@example.com',
        starts_at,
        ends_at: new Date(starts_at.getTime() + 60_000),
        time_zone: 'Europe/Zurich',
      },
    });
  }
  expect(await cleanUpRequests(db)).toEqual({ requests: 1, bookings: 1 });
  expect(await db.link_requests.findMany({ select: { name: true } })).toEqual([{ name: 'neu' }]);
});

it('leert Wartelisten nach dem Start und ohne Bestätigung', async () => {
  const ago = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000);
  const owner = await db.users.create({ data: { email: 'aktion@example.com' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'aktion', name: 'Aktion' },
  });
  const tier = await db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  const page = (slug: string, days: number) =>
    db.campaign_pages.create({
      data: { creator_id, slug, title: slug, tier_id: tier.id, starts_at: ago(days) },
    });
  const [soon, old] = [await page('bald', -5), await page('alt', 91)];
  const entry = (email: string, data: object) =>
    db.waitlist_entries.create({
      data: { creator_id, campaign_page_id: soon.id, email: `${email}@example.com`, ...data },
    });
  await entry('wartet', { confirmed_at: ago(40), created_at: ago(40) });
  await entry('frisch', { created_at: ago(6) });
  await entry('gemeldet', { confirmed_at: ago(40), notified_at: ago(8) });
  await entry('unbestaetigt', { created_at: ago(8) });
  await entry('vergessen', { confirmed_at: ago(95), campaign_page_id: old.id });
  expect(await cleanUpWaitlists(db)).toEqual({ waitlist: 3 });
  const left = await db.waitlist_entries.findMany({ select: { email: true }, orderBy: { email: 'asc' } });
  expect(left.map((row) => row.email)).toEqual(['frisch@example.com', 'wartet@example.com']);
});

it('entfernt gelöschte Beiträge nach 30 Tagen samt ihren Dateien', async () => {
  const { files, storage } = createMemoryStorage();
  await purgePosts(db); // Reste der Tests davor
  const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
  const user = await db.users.create({ data: { email: 'g@example.com' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: user.id, handle: 'papierkorb', name: 'P' },
  });
  const add = async (title: string, deleted_at: Date | null, status = 'ready') => {
    const file = await db.media_assets.create({
      data: {
        creator_id,
        uploaded_by: user.id,
        kind: 'image',
        purpose: 'content',
        status,
        storage_key: `original/${title}`,
        file_name: title,
        mime_type: 'image/png',
        size_bytes: 1,
        created_at: day(90),
        media_variants: {
          create: { kind: 'display', storage_key: `images/${title}`, mime_type: 'image/webp' },
        },
      },
    });
    for (const key of [`original/${title}`, `images/${title}`]) files.set(key, Buffer.from(title));
    return db.posts.create({
      data: {
        creator_id,
        type: 'image',
        title,
        slug: title,
        deleted_at,
        prices: { create: { currency: 'CHF', amount_minor: 500, billing_interval: 'once' } },
        post_media: { create: { media_id: file.id, position: 0 } },
      },
    });
  };
  await add('sichtbar', null);
  await add('im-papierkorb', day(29));
  await add('weg', day(32));
  await add('gesperrt', day(32), 'blocked');
  const reported = await add('gemeldet', day(32));
  const report = await db.reports.create({
    data: {
      target_type: 'post',
      target_id: reported.id,
      category: 'spam',
      reporter_email: 'x@example.com',
      due_at: new Date(),
    },
  });
  const sold = await add('verkauft', day(32));
  await db.orders.create({
    data: {
      creator_id,
      user_id: user.id,
      currency: 'CHF',
      total_minor: 500,
      order_items: { create: { kind: 'post', post_id: sold.id, amount_minor: 500 } },
    },
  });
  const left = async () =>
    (await db.posts.findMany({ where: { creator_id }, orderBy: { title: 'asc' } })).map((p) => p.title);

  expect(await purgePosts(db)).toEqual({ posts: 2 });
  expect(await cleanUpFiles(db, storage)).toEqual({ files: 1 });
  expect(await left()).toEqual(['gemeldet', 'im-papierkorb', 'sichtbar', 'verkauft']);
  expect([...files.keys()].filter((key) => key.endsWith('/weg'))).toEqual([]);
  expect(files.has('original/gesperrt')).toBe(true);
  await db.reports.update({ where: { id: report.id }, data: { status: 'dismissed' } });
  expect(await purgePosts(db)).toEqual({ posts: 1 });
});

it('löscht Profilbilder, die niemand mehr trägt', async () => {
  const { files, storage } = createMemoryStorage();
  const user = await db.users.create({ data: { email: `${randomUUID()}@example.com` } });
  const picture = async (name: string, days: number, status = 'ready', purpose = 'avatar') => {
    files.set(name, Buffer.from(name));
    return db.media_assets.create({
      data: {
        uploaded_by: user.id,
        kind: 'image',
        purpose,
        status,
        file_name: name,
        mime_type: 'image/webp',
        size_bytes: 1,
        created_at: new Date(Date.now() - days * 24 * 3600 * 1000),
        media_variants: { create: { kind: 'display', storage_key: name, mime_type: 'image/webp' } },
      },
    });
  };
  const worn = await picture('getragen', 5);
  await picture('ersetzt', 5);
  await picture('eben', 0);
  await picture('gesperrt', 5, 'blocked');
  await db.users.update({ where: { id: user.id }, data: { avatar_media_id: worn.id } });
  // Bilder eigener Pakete bleiben, solange sie in einem stecken.
  const creator = await db.creators.create({
    data: { owner_user_id: user.id, handle: `paket-${randomUUID().slice(0, 8)}`, name: 'Mira' },
  });
  const inPack = await picture('im-paket', 5, 'ready', 'avatar_pack');
  await picture('ohne-paket', 5, 'ready', 'avatar_pack');
  await db.avatar_packs.create({
    data: {
      creator_id: creator.id,
      name: 'Füchse',
      avatar_pack_images: { create: { media_id: inPack.id, position: 0 } },
    },
  });
  expect(await cleanUpAvatars(db, storage)).toEqual({ avatars: 2 });
  expect([...files.keys()].sort()).toEqual(['eben', 'gesperrt', 'getragen', 'im-paket']);
});

it('vergisst nach 90 Tagen, wann ein Mitglied da war', async () => {
  const day = (ago: number) =>
    new Date(new Date(Date.now() - ago * 24 * 3600 * 1000).toISOString().slice(0, 10));
  const user = await db.users.create({ data: { email: `${randomUUID()}@example.com` } });
  const creator = await db.creators.create({
    data: { owner_user_id: user.id, handle: `aktiv-${randomUUID().slice(0, 8)}`, name: 'Mira' },
  });
  await db.member_activity.createMany({
    data: [1, 89, 92].map((n) => ({ creator_id: creator.id, user_id: user.id, day: day(n) })),
  });
  expect(await cleanUpActivity(db)).toEqual({ days: 1 });
  expect(await db.member_activity.count()).toBe(2);
});

it('leert Foren 30 Tage nach dem Löschen und beendet Sperren', async () => {
  const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
  const { files, storage } = createMemoryStorage();
  const user = await db.users.create({ data: { email: 'forum@example.com' } });
  const voter = await db.users.create({ data: { email: 'stimme@example.com' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: user.id, handle: 'forum', name: 'Forum' },
  });
  const forum = await db.forums.create({ data: { creator_id, name: 'Küche', slug: 'kueche' } });
  const base = { creator_id, forum_id: forum.id, user_id: user.id };
  const thread = async (slug: string, deleted_at: Date | null) => {
    const file = await db.media_assets.create({
      data: {
        uploaded_by: user.id,
        kind: 'image',
        purpose: 'community',
        status: 'ready',
        storage_key: `forum/${slug}`,
        file_name: slug,
        mime_type: 'image/png',
        size_bytes: 1,
        created_at: day(90),
      },
    });
    files.set(`forum/${slug}`, Buffer.from(slug));
    const row = await db.forum_threads.create({
      data: { ...base, type: 'image', title: slug, slug, deleted_at },
    });
    await db.forum_thread_media.create({
      data: { creator_id, thread_id: row.id, media_id: file.id, position: 0 },
    });
    return row;
  };
  const answer = (
    thread_id: string,
    deleted_at: Date | null = null,
    parent_id?: string,
    id: string = randomUUID(),
  ) =>
    db.forum_comments.create({
      data: {
        id,
        path: [...(parent_id ? [parent_id] : []), id],
        ...base,
        thread_id,
        parent_id,
        deleted_at,
        search_text: 'Text',
        blocks: [{ kind: 'paragraph', content: { text: 'Text' } }],
      },
    });
  const kept = await thread('sichtbar', null);
  await thread('eben', day(29));
  await thread('weg', day(31));
  const reported = await thread('gemeldet', day(31));
  await db.reports.create({
    data: {
      target_type: 'forum_comment',
      target_id: (await answer(reported.id)).id,
      category: 'spam',
      reporter_email: 'x@example.com',
      due_at: new Date(),
    },
  });
  // Bilder aus dem Chat gehen mit ihrer Nachricht, die übrigen bleiben.
  const picture = async (name: string, comment_id: string) => {
    const file = await db.media_assets.create({
      data: {
        uploaded_by: user.id,
        kind: 'image',
        purpose: 'community',
        status: 'ready',
        storage_key: `forum/${name}`,
        file_name: name,
        mime_type: 'image/png',
        size_bytes: 1,
        created_at: day(90),
      },
    });
    files.set(`forum/${name}`, Buffer.from(name));
    await db.forum_comment_media.create({
      data: { creator_id, comment_id, media_id: file.id, position: 0 },
    });
  };
  await picture('chat-bleibt', (await answer(kept.id)).id);
  const parent = await answer(kept.id, day(31));
  await picture('chat-weg', parent.id);
  await answer(kept.id, null, parent.id);
  await answer(kept.id, day(31));
  await db.forums.create({ data: { creator_id, name: 'Alt', slug: 'alt', deleted_at: day(31) } });

  expect(await purgeForums(db)).toEqual({ forums: 1, threads: 1, comments: 1 });
  await cleanUpFiles(db, storage);
  expect([...files.keys()].sort()).toEqual([
    'forum/chat-bleibt',
    'forum/eben',
    'forum/gemeldet',
    'forum/sichtbar',
  ]);
  expect(await db.forum_comments.findUnique({ where: { id: parent.id } })).toMatchObject({
    blocks: [],
    search_text: '',
  });

  await db.forum_votes.create({ data: { creator_id, user_id: voter.id, thread_id: kept.id, value: 1 } });
  await db.community_bans.create({
    data: {
      creator_id,
      user_id: voter.id,
      kind: 'ban',
      reason: 'Streit',
      created_by: user.id,
      created_at: day(3),
      ends_at: day(1),
    },
  });
  expect(await endBans(db)).toEqual({ bans: 1 });
  expect(await endBans(db)).toEqual({ bans: 0 });
  expect(await db.forum_threads.findUnique({ where: { id: kept.id } })).toMatchObject({ ups: 1 });
});

it('löscht Kopien mit Wasserzeichen nach einem Tag, aber nicht den Code', async () => {
  const { files, storage } = createMemoryStorage();
  const owner = await db.users.create({ data: { email: 'kopie@example.com' } });
  const creator = await db.creators.create({
    data: { owner_user_id: owner.id, handle: 'kopie', name: 'Kopie' },
  });
  const add = async (code: string, hours: number) => {
    const media = await db.media_assets.create({
      data: {
        creator_id: creator.id,
        uploaded_by: owner.id,
        kind: 'file',
        purpose: 'content',
        file_name: 'a.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1,
      },
    });
    const storage_key = `copies/${code}`;
    files.set(storage_key, Buffer.from('x'));
    const prepared_at = new Date(Date.now() - hours * 3_600_000);
    await db.download_marks.create({
      data: { code, creator_id: creator.id, media_id: media.id, user_id: owner.id, storage_key, prepared_at },
    });
  };
  await add('AAAAAAAA', 25);
  await add('BBBBBBBB', 23);
  expect(await expireCopies(db, storage)).toEqual({ copies: 1 });
  expect([...files.keys()]).toEqual(['copies/BBBBBBBB']);
  expect(await db.download_marks.count({ where: { creator_id: creator.id } })).toBe(2);
});

it('leert gelöschte Kommentare nach 30 Tagen samt Bild und Video', async () => {
  const { files, storage } = createMemoryStorage();
  const user = await db.users.create({ data: { email: 'kommentar@example.com' } });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: user.id, handle: 'kommentare', name: 'Mira' },
  });
  const post = await db.posts.create({ data: { creator_id, type: 'text', title: 'Hallo', slug: 'hallo' } });
  const day = (days: number) => new Date(Date.now() - days * 86_400_000);
  const comment = async (name: string, kind: string, deleted_at: Date | null) => {
    const row = await db.comments.create({
      data: { creator_id, post_id: post.id, user_id: user.id, body: name, deleted_at },
    });
    const file = await db.media_assets.create({
      data: {
        uploaded_by: user.id,
        kind,
        purpose: 'community',
        status: 'ready',
        storage_key: `kommentar/${name}`,
        file_name: name,
        mime_type: 'image/png',
        size_bytes: 1,
        created_at: day(90),
      },
    });
    files.set(`kommentar/${name}`, Buffer.from(name));
    await db.comment_media.create({
      data: { creator_id, comment_id: row.id, media_id: file.id, position: 0 },
    });
    return row;
  };
  await comment('steht', 'image', null);
  await comment('film', 'video', null);
  await comment('eben', 'image', day(29));
  const gone = await comment('weg', 'image', day(31));
  await comment('film-weg', 'video', day(31));
  const reported = await comment('gemeldet', 'image', day(31));
  await db.reports.create({
    data: {
      target_type: 'comment',
      target_id: reported.id,
      category: 'spam',
      reporter_email: 'x@example.com',
      due_at: new Date(),
    },
  });
  expect(await purgeComments(db)).toEqual({ comments: 2 });
  await cleanUpFiles(db, storage);
  await cleanUpVideos(db, storage);
  expect([...files.keys()].filter((key) => key.startsWith('kommentar/')).sort()).toEqual([
    'kommentar/eben',
    'kommentar/film',
    'kommentar/gemeldet',
    'kommentar/steht',
  ]);
  expect(await db.comments.findUnique({ where: { id: gone.id } })).toMatchObject({ body: '' });
});
