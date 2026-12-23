import { createMemoryStorage } from '@aera/core/testing';
import { createToken, hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanUpLogins, cleanUpUploads, expireExports } from '../src/cleanup';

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
