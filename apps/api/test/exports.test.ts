import { afterAll, beforeAll, expect, it } from 'vitest';
import { fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

it('nimmt Exporte an und gibt die Datei nur dem Creator selbst', async () => {
  const { creator } = fixtures(h);
  const [mira, noah] = [await creator(), await creator()];
  const start = (body: object) => mira.request('POST', '/v1/exports', body);
  const started = await start({ kind: 'members' });
  expect(started.statusCode).toBe(202);
  const { id } = started.json();
  expect(h.jobs).toContainEqual(['export', id]);
  expect(code(await start({ kind: 'members' }))).toEqual([409, 'export_running']);
  const url = `/v1/exports/${id}/download`;
  expect((await mira.request('GET', url)).statusCode).toBe(404);

  const data = {
    status: 'ready',
    storage_key: 'exports/x.csv',
    expires_at: new Date(Date.now() + 1000_000),
  };
  await h.db.export_jobs.update({ where: { id }, data });
  expect((await mira.get('/exports')).items).toMatchObject([{ id, kind: 'members', status: 'ready' }]);
  const link = (await mira.request('GET', url)).json().url;
  expect(link).toMatch(/exports\/x\.csv\?name=ovateo-mitglieder\d+-mitglieder-\d{4}-\d\d-\d\d\.csv$/);
  expect((await noah.request('GET', url)).statusCode).toBe(404);
  expect((await noah.get('/exports')).items).toEqual([]);
  await h.db.export_jobs.update({ where: { id }, data: { expires_at: new Date(0) } });
  expect((await mira.request('GET', url)).statusCode).toBe(404);
});

it('verlangt den zweiten Faktor und einen sinnvollen Zeitraum', async () => {
  const mira = await fixtures(h).creator();
  const start = (body: object) => mira.request('POST', '/v1/exports', body);
  const period = { period_start: '2026-01-01', period_end: '2026-03-31' };
  expect((await start({ kind: 'accounting', ...period })).statusCode).toBe(202);
  const row = await h.db.export_jobs.findFirst({ where: { creator_id: mira.id } });
  expect(row).toMatchObject({ period_start: new Date('2026-01-01'), period_end: new Date('2026-03-31') });
  expect((await start({ kind: 'content', ...period })).statusCode).toBe(422);
  expect((await start({ kind: 'revenue', ...period, period_end: '2025-01-01' })).statusCode).toBe(422);
  await h.db.sessions.updateMany({ where: { user_id: mira.user.id }, data: { mfa_verified_at: null } });
  expect(code(await start({ kind: 'content' }))).toEqual([403, 'mfa_required']);
  await h.db.export_jobs.update({
    where: { id: row!.id },
    data: { status: 'ready', storage_key: 'exports/y.csv', expires_at: new Date(Date.now() + 1000_000) },
  });
  expect(code(await mira.request('GET', `/v1/exports/${row!.id}/download`))).toEqual([403, 'mfa_required']);
  // Die eigenen Daten gibt es auch ohne, und die Liste lässt sich darauf beschränken.
  expect((await start({ kind: 'personal_data', ...period })).statusCode).toBe(422);
  expect((await start({ kind: 'personal_data' })).statusCode).toBe(202);
  expect((await mira.get('/exports?kind=personal_data')).items).toMatchObject([{ kind: 'personal_data' }]);
});
