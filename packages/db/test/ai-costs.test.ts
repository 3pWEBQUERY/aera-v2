import type { AiSettings } from '@aera/core/ai';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDb, type Db } from '../src';
import { aiUsage, beginAiCall } from '../src/ai';
import { createTestDatabase } from '../src/testing';

let db: Db;
let database: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

const settings: AiSettings = {
  feature: 'highlights',
  model: 'gpt-6.3-astra',
  enabled: true,
  dailyLimit: null,
  revision: 0,
  updatedAt: null,
};

it('bepreist auch parallele Anfragen und messbare Fehler einmal und bewertet die Kontextlänge pro Aufruf', async () => {
  const start = new Date();
  const usage = {
    input_tokens: 150_000,
    input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 2000 },
    output_tokens: 100,
    output_tokens_details: { reasoning_tokens: 44 },
  };
  const [one, two] = await Promise.all([beginAiCall(db, settings), beginAiCall(db, settings)]);
  expect(one).toBeTypeOf('function');
  expect(two).toBeTypeOf('function');
  await Promise.all([one!('success', usage), one!('failed', usage), two!('failed', usage)]);
  const three = await beginAiCall(db, settings);
  await three!('failed');
  const rows = await aiUsage(db, 2, new Date());
  const total = 2n * (144000n * 8000n + 4000n * 400n + 2000n * 10000n + 100n * 40000n);
  expect(rows.reduce((n, r) => n + BigInt(r.usdNano ?? 0), 0n)).toBe(total);
  expect(rows.reduce((n, r) => n + r.priced, 0)).toBe(2);
  expect(rows.reduce((n, r) => n + r.requests, 0)).toBe(3);
  expect(rows.reduce((n, r) => n + r.failed, 0)).toBe(2);
  if (start.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)) {
    expect(await db.ai_usage_daily.findFirst()).toMatchObject({
      cache_write_tokens: 4000n,
      cached_tokens: 8000n,
      measured: 2,
    });
  }
});

it('unterscheidet unbekannte Tarife und gemessene Nullkosten', async () => {
  for (const model of ['gpt-99', 'gpt-5.4-mini']) {
    const finish = await beginAiCall(db, { ...settings, model, feature: 'drafts' });
    await finish!('success', { input_tokens: 0, output_tokens: 0 });
  }
  const rows = await aiUsage(db, 2, new Date());
  expect(rows.find((r) => r.model === 'gpt-99')).toMatchObject({ measured: 1, priced: 0, usdNano: null });
  expect(rows.find((r) => r.model === 'gpt-5.4-mini')).toMatchObject({
    measured: 1,
    priced: 1,
    usdNano: '0',
  });
});
