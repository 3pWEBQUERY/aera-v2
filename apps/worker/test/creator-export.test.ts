import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { fromBuffer } from 'yauzl';
import { exportCreatorData } from '../src/creator-export';
import { toCsv } from '../src/csv';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creatorId: string;
let ownerId: string;
const sent: Mail[] = [];
const { files, storage } = createMemoryStorage();

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: ownerId } = await db.users.create({
    data: { email: 'mira@example.com', time_zone: 'Europe/Zurich' },
  }));
  ({ id: creatorId } = await db.creators.create({
    data: { owner_user_id: ownerId, handle: 'mira', name: 'Mira' },
  }));
  const lea = await db.users.create({ data: { email: 'lea@example.com', display_name: '=SUMME(A1)' } });
  const tom = await db.users.create({ data: { email: 'tom@example.com', display_name: 'Tom' } });
  const base = { creator_id: creatorId };
  for (const [user, email_opt_in_at] of [
    [lea, new Date()],
    [tom, null],
  ] as const)
    await db.follows.create({ data: { ...base, user_id: user.id, email_opt_in_at } });
  await db.member_notes.create({
    data: { ...base, user_id: tom.id, author_user_id: ownerId, body: 'Mag "Rosen";\nund Tee' },
  });
  // Kurz nach Mitternacht in Zürich, in UTC noch der Vortag.
  for (const [paid, gross] of [
    ['2026-03-31T22:30:00Z', 1000],
    ['2026-05-02T10:00:00Z', 500],
  ] as const) {
    const order = await db.orders.create({
      data: {
        ...base,
        user_id: lea.id,
        status: 'paid',
        currency: 'CHF',
        total_minor: gross,
        order_items: { create: { kind: 'tip', amount_minor: gross } },
      },
    });
    const payment = await db.payments.create({
      data: {
        ...base,
        user_id: lea.id,
        order_id: order.id,
        status: 'succeeded',
        method: 'card',
        currency: 'CHF',
        gross_minor: gross,
        processing_fee_minor: 59,
        platform_fee_bps: 0,
        platform_fee_minor: 0,
        creator_net_minor: gross - 59,
        paid_at: new Date(paid),
      },
    });
    await db.ledger_transactions.create({
      data: {
        kind: 'payment',
        payment_id: payment.id,
        source_key: `payment/${payment.id}`,
        created_at: new Date(paid),
        ledger_entries: {
          create: [
            { ...base, account: 'gross', currency: 'CHF', amount_minor: gross },
            { ...base, account: 'processing_fee', currency: 'CHF', amount_minor: -59 },
            { ...base, account: 'creator_balance', currency: 'CHF', amount_minor: 59 - gross },
          ],
        },
      },
    });
  }
  await db.payouts.create({
    data: {
      ...base,
      stripe_payout_id: 'po_1',
      currency: 'CHF',
      amount_minor: 941,
      status: 'paid',
      created_at: new Date('2026-04-06T08:00:00Z'),
    },
  });
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

async function run(kind: string, period: { period_start?: Date; period_end?: Date } = {}) {
  const { id } = await db.export_jobs.create({
    data: { requested_by: ownerId, creator_id: creatorId, kind, ...period },
  });
  const deps = {
    db,
    storage,
    webOrigin: 'https://aera.test',
    sendMail: async (mail: Mail) => {
      sent.push(mail);
      return 'mail_1';
    },
  };
  expect(await exportCreatorData(deps, { id })).toBe('ready');
  expect(await exportCreatorData(deps, { id })).toBe('obsolete');
  const job = await db.export_jobs.findUniqueOrThrow({ where: { id } });
  return { job, file: files.get(job.storage_key!)! };
}
const unzip = (file: Buffer) =>
  new Promise<Record<string, Buffer>>((resolve, reject) => {
    const content: Record<string, Buffer> = {};
    fromBuffer(file, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip.on('entry', (entry) =>
        zip.openReadStream(entry, async (err, stream) => {
          if (err) return reject(err);
          content[entry.fileName] = await buffer(stream);
          zip.readEntry();
        }),
      );
      zip.on('end', () => resolve(content));
      zip.on('error', reject);
      zip.readEntry();
    });
  });
const lines = (file: Buffer) => file.toString().replace('\uFEFF', '').trim().split('\r\n');

it('schreibt Tabellen, in denen fremder Text keine Formel wird', () => {
  expect(
    toCsv(
      ['A', 'B'],
      [
        ['=1+1', -5],
        ['a;"b"', null],
      ],
    ).toString(),
  ).toBe('\uFEFFA;B\r\n\'=1+1;-5\r\n"a;""b""";\r\n');
});

it('nennt E-Mail-Adressen nur mit Zustimmung und meldet den Export', async () => {
  const { job, file } = await run('members');
  const [head, ...rows] = lines(file);
  expect(head).toBe('Name;E-Mail;Status;Stufe;Dabei seit;Monate Mitglied;Bezahlt CHF');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatch(/^'=SUMME\(A1\);lea@example\.com;Follower;;20.+;0;15$/);
  expect(rows[1]).toMatch(/^Tom;;Follower;;20.+;0;0$/);
  expect(job.expires_at!.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  expect(sent.at(-1)).toMatchObject({ to: 'mira@example.com', subject: 'Dein Export ist bereit' });
  expect(sent.at(-1)!.text).toContain('https://aera.test/studio/exporte');

  // Der neue Export ersetzt den alten derselben Art.
  await run('members');
  expect(files.has(job.storage_key!)).toBe(false);
  expect((await db.export_jobs.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('expired');
});

it('grenzt Zahlungen und Buchungen auf Tage in der Zeitzone des Kontos ein', async () => {
  const april = { period_start: new Date('2026-04-01'), period_end: new Date('2026-04-30') };
  const { file: payments } = await run('revenue', april);
  expect(lines(payments).slice(1)).toEqual([
    "2026-04-01 00:30;;Trinkgeld;;'=SUMME(A1);Bezahlt;CHF;10;0;0.59;0;9.41;0",
  ]);
  expect(lines((await run('revenue')).file)).toHaveLength(3);
  const { file: ledger } = await run('accounting', april);
  expect(lines(ledger).slice(1)).toEqual([
    '2026-04-01 00:30;Zahlung;;;CHF;10;0;-0.59;0;9.41;0',
    '2026-04-06 10:00;Auszahlung;;;CHF;0;0;0;0;0;-9.41',
  ]);

  // Eine Erstattung geht auf, obwohl die Plattform die Kosten trägt; die Gebühr eines Streitfalls betrifft nur sie.
  const [paid] = await db.payments.findMany({ where: { creator_id: creatorId, gross_minor: 500 } });
  for (const [kind, entries] of [
    ['refund', { gross: -500, platform_cost: 59, creator_balance: 441 }],
    ['adjustment', { processing_fee: -2000, platform_cost: 2000 }],
  ] as const) {
    await db.ledger_transactions.create({
      data: {
        kind,
        payment_id: paid!.id,
        source_key: `${kind}/${paid!.id}`,
        created_at: new Date('2026-06-02T10:00:00Z'),
        ledger_entries: {
          create: Object.entries(entries).map(([account, amount_minor]) => ({
            creator_id: creatorId,
            account,
            currency: 'CHF',
            amount_minor,
          })),
        },
      },
    });
  }
  const { file: june } = await run('accounting', { period_start: new Date('2026-06-01') });
  expect(lines(june).slice(1)).toEqual(['2026-06-02 12:00;Rückerstattung;;;CHF;-5;0;0.59;0;-4.41;0']);

  // Ein Werbeanteil stammt aus dem Verkauf eines anderen Creators; dessen Beleg und Titel bleiben verborgen.
  const other = await db.creators.create({
    data: { owner_user_id: paid!.user_id, handle: 'geworben', name: 'Geworben' },
  });
  const base = { creator_id: other.id, user_id: paid!.user_id, status: 'succeeded', currency: 'CHF' };
  const order = await db.orders.create({
    data: {
      ...base,
      status: 'paid',
      total_minor: 1000,
      order_items: { create: { kind: 'tip', amount_minor: 1000 } },
    },
  });
  const sold = await db.payments.create({
    data: {
      ...base,
      order_id: order.id,
      item_name: 'Geheimer Titel',
      receipt_number: '2026-999999',
      method: 'card',
      gross_minor: 1000,
      processing_fee_minor: 59,
      platform_fee_minor: 50,
      creator_net_minor: 891,
    },
  });
  await db.ledger_transactions.create({
    data: {
      kind: 'referral_share',
      payment_id: sold.id,
      source_key: `referral/${sold.id}`,
      created_at: new Date('2026-07-02T10:00:00Z'),
      ledger_entries: {
        create: [
          { creator_id: other.id, account: 'platform_fee', currency: 'CHF', amount_minor: 10 },
          { creator_id: creatorId, account: 'referral_share', currency: 'CHF', amount_minor: -10 },
        ],
      },
    },
  });
  const { file: july } = await run('accounting', { period_start: new Date('2026-07-01') });
  expect(lines(july).slice(1)).toEqual(['2026-07-02 12:00;Anteil aus Empfehlung;;;CHF;0;0;0;0;0.1;0']);
});

it('packt Beiträge mit ihren Dateien und alle Tabellen in ein Archiv', async () => {
  const media = async (kind: string, file_name: string, purpose = 'content') => {
    const storage_key = `media/${randomUUID()}`;
    files.set(storage_key, Buffer.from(file_name));
    return db.media_assets.create({
      data: {
        creator_id: creatorId,
        uploaded_by: ownerId,
        kind,
        purpose,
        status: 'ready',
        file_name,
        mime_type: 'application/octet-stream',
        size_bytes: 1,
        ...(kind === 'image'
          ? { media_variants: { create: { kind: 'display', storage_key, mime_type: 'image/webp' } } }
          : { storage_key }),
      },
    });
  };
  const song = await media('audio', 'Lied: eins.mp3');
  const photo = await media('image', 'Foto.jpg');
  await media('image', 'Profil.png', 'public_image');
  const add = (title: string, slug: string, data: object) =>
    db.posts.create({ data: { creator_id: creatorId, type: 'text', title, slug, ...data } });
  await add('Erster <3', 'erster', {
    status: 'published',
    published_at: new Date('2026-06-01T12:00:00Z'),
    post_blocks: {
      create: { position: 0, kind: 'paragraph', content: { text: 'Hallo & Tee' } },
    },
    post_media: {
      createMany: { data: [song, photo].map(({ id }, position) => ({ media_id: id, position })) },
    },
  });
  await add('Weg', 'weg', { deleted_at: new Date() });
  const course = await db.courses.create({
    data: { creator_id: creatorId, name: 'Klavier', slug: 'klavier' },
  });
  const module = await db.modules.create({
    data: { creator_id: creatorId, course_id: course.id, title: 'Anfang', position: 0 },
  });
  await db.lessons.create({
    data: {
      creator_id: creatorId,
      course_id: course.id,
      module_id: module.id,
      position: 0,
      kind: 'quiz',
      title: 'Kurz geprüft',
      quiz: {
        pass_percent: 70,
        questions: [
          {
            question: 'Wie viele Tasten?',
            answers: [
              { text: '88', correct: true },
              { text: '99', correct: false },
            ],
          },
        ],
      },
    },
  });

  const all = await unzip((await run('creator_full')).file);
  expect(Object.keys(all).sort()).toEqual([
    'beitraege.csv',
    'beitraege/2026-06-01-erster/01-Lied- eins.mp3',
    'beitraege/2026-06-01-erster/02-Foto.webp',
    'beitraege/2026-06-01-erster/beitrag.html',
    'buchhaltung.csv',
    'kurse.csv',
    'kurse/klavier/01-01-Kurz geprüft/lektion.html',
    'mitglieder.csv',
    'notizen.csv',
    'produkte.csv',
    'weitere-medien/01-Profil.webp',
    'zahlungen.csv',
  ]);
  expect(all['beitraege/2026-06-01-erster/01-Lied- eins.mp3']!.toString()).toBe('Lied: eins.mp3');
  const page = all['beitraege/2026-06-01-erster/beitrag.html']!.toString();
  expect(page).toContain('Hallo &#38; Tee');
  expect(page).toContain('href="02-Foto.webp"');
  expect(all['notizen.csv']!.toString()).toContain('"Mag ""Rosen"";\nund Tee"');

  expect(all['kurse.csv']!.toString()).toContain('Klavier');
  expect(all['kurse/klavier/01-01-Kurz geprüft/lektion.html']!.toString()).toContain('88 (richtig)');

  const content = await unzip((await run('content')).file);
  expect(Object.keys(content)).not.toContain('mitglieder.csv');
  expect(Object.keys(content)).toHaveLength(8);
});

it('sichert Entwurf, öffentlichen Stand und Vorlagen im Export des Creators', async () => {
  const content = { draft: { brand: 'Werkstatt' }, live: null, templates: [], history: [], aliases: {} };
  await db.creator_websites.create({ data: { creator_id: creatorId, draft: content.draft } });
  const all = await unzip((await run('creator_full')).file);
  expect(JSON.parse(all['website.json']!.toString())).toEqual(content);
});

it('meldet eine fehlende Datei als Fehler, statt hängen zu bleiben', async () => {
  const variant = await db.media_variants.findFirstOrThrow({ where: { kind: 'display' } });
  files.delete(variant.storage_key);
  await expect(run('content')).rejects.toThrow('fehlt');
});
