import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const packageDir = fileURLToPath(new URL('..', import.meta.url));

/** Legt eine leere Datenbank mit allen Migrationen an. Nur für Tests. */
export async function createTestDatabase() {
  const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://aera:aera@localhost:5432/aera');
  const name = `aera_test_${randomBytes(6).toString('hex')}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: base.href });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await admin(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: packageDir,
    env: { ...process.env, DATABASE_URL: url.href },
    stdio: 'pipe',
  });
  return { url: url.href, drop: () => admin(`drop database if exists ${name} with (force)`) };
}
