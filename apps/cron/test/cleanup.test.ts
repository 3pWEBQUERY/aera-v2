import { createToken, hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanUpLogins } from '../src/cleanup';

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
