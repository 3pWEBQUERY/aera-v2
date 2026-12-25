import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { checkDatabaseTime, createDb } from '../src/index';
import { createTestDatabase } from '../src/testing';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => {
  database = await createTestDatabase();
}, 60_000);
afterAll(() => database?.drop());

it('verwendet UTC auch bei anderer Vorgabe und erhält weitere Verbindungsoptionen', async () => {
  const url = new URL(database.url);
  url.searchParams.set('options', '-c timezone=Europe/Zurich -c statement_timeout=45s');
  const db = createDb(url.href);
  try {
    await checkDatabaseTime(db);
    const rows = await db.$queryRaw<
      { timeout: string }[]
    >`select current_setting('statement_timeout') as timeout`;
    expect(rows).toEqual([{ timeout: '45s' }]);
  } finally {
    await db.$disconnect();
  }
});

it('erfüllt alle Regeln aus docs/spec/schema-tests.sql', async () => {
  const sql = readFileSync(new URL('../../../docs/spec/schema-tests.sql', import.meta.url), 'utf8');
  const client = new pg.Client({ connectionString: database.url });
  const passed: string[] = [];
  client.on('notice', (n) => n.message?.startsWith('ok ') && passed.push(n.message));
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
  expect(passed).toHaveLength(29);
});

it('hat ein Prisma-Schema, das zu den Migrationen passt', () => {
  const before = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const pulled = execFileSync('pnpm', ['exec', 'prisma', 'db', 'pull', '--print'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, DATABASE_URL: database.url },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  expect(pulled.trim()).toBe(before.trim());
}, 60_000);
