import { closeMemberships, isClosing } from '@aera/db/deletion';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

it('bereitet den Datenexport vor und gibt ihn nur der Person selbst', async () => {
  const [lea, tom] = [await fan(h), await fan(h)];
  const start = () => lea.request('POST', '/v1/exports', { kind: 'personal_data' });
  const started = await start();
  expect(started.statusCode).toBe(202);
  const { id } = started.json();
  expect(h.jobs).toContainEqual(['export', id]);
  expect(code(await start())).toEqual([409, 'export_running']);
  const url = `/v1/exports/${id}/download`;
  expect((await lea.request('GET', url)).statusCode).toBe(404);

  const data = {
    status: 'ready',
    storage_key: 'exports/x.json',
    expires_at: new Date(Date.now() + 1000_000),
  };
  await h.db.export_jobs.update({ where: { id }, data });
  expect((await lea.request('GET', '/v1/exports')).json().items).toMatchObject([{ id, status: 'ready' }]);
  expect((await lea.request('GET', url)).json().url).toMatch(/exports\/x\.json\?name=ovateo-daten-/);
  expect((await tom.request('GET', url)).statusCode).toBe(404);
  expect((await tom.request('GET', '/v1/exports')).json().items).toEqual([]);
  await h.db.export_jobs.update({ where: { id }, data: { expires_at: new Date(0) } });
  expect((await lea.request('GET', url)).statusCode).toBe(404);
  expect(code(await lea.request('POST', '/v1/exports', { kind: 'members' }))).toEqual([
    403,
    'creator_required',
  ]);
});

it('plant die Löschung und lässt sie zurückziehen', async () => {
  const lea = await fan(h);
  const URL = '/v1/me/deletion';
  expect((await lea.request('GET', URL)).json()).toEqual({ request: null, blocked_by: null });
  const planned = await lea.request('POST', URL);
  expect(planned.statusCode).toBe(201);
  const days = (Date.parse(planned.json().execute_at) - Date.now()) / 86_400_000;
  expect(Math.round(days)).toBe(14);
  expect(h.jobs).toContainEqual(['deletion', planned.json().id]);
  expect(code(await lea.request('POST', URL))).toEqual([409, 'deletion_scheduled']);
  expect((await lea.request('GET', URL)).json().request.id).toBe(planned.json().id);
  expect((await lea.request('DELETE', URL)).statusCode).toBe(204);
  expect((await lea.request('DELETE', URL)).statusCode).toBe(404);
});

it('verlangt zuerst die Kündigung laufender Mitgliedschaften', async () => {
  const mira = await creator(h);
  const lea = await fan(h);
  const tier = await h.db.tiers.create({ data: { creator_id: mira.id, name: 'Backstage', rank: 1 } });
  const price = await h.db.prices.create({
    data: {
      creator_id: mira.id,
      tier_id: tier.id,
      currency: 'CHF',
      amount_minor: 800,
      billing_interval: 'month',
    },
  });
  const { id } = await h.db.subscriptions.create({
    data: {
      creator_id: mira.id,
      user_id: lea.user.id,
      tier_id: tier.id,
      price_id: price.id,
      currency: 'CHF',
      status: 'active',
      stripe_subscription_id: 'sub_1',
    },
  });
  expect(code(await lea.request('POST', '/v1/me/deletion'))).toEqual([409, 'membership_active']);
  await h.db.subscriptions.update({ where: { id }, data: { cancel_at_period_end: true } });
  expect((await lea.request('POST', '/v1/me/deletion')).statusCode).toBe(201);

  // Die eigene Seite verkauft nichts mehr und wartet, bis die bezahlte Zeit ihrer Mitglieder um ist.
  const end = new Date(Date.now() + 40 * 86_400_000);
  await h.db.subscriptions.update({
    where: { id },
    data: { cancel_at_period_end: false, current_period_end: end },
  });
  const planned = await mira.request('POST', '/v1/me/deletion');
  expect(planned.statusCode).toBe(201);
  expect(Date.parse(planned.json().execute_at)).toBe(end.getTime() + 86_400_000);
  expect(await isClosing(h.db, mira.id)).toBe(true);
  const [canceled, ended]: string[][] = [[], []];
  const run = () =>
    closeMemberships(
      h.db,
      {
        cancelMembership: async (stripeId) => void canceled!.push(stripeId),
        endMembership: async (stripeId) => void ended!.push(stripeId),
      },
      (err) => {
        throw err;
      },
    );
  await run();
  await run();
  expect(canceled).toEqual(['sub_1']);
  expect(await h.db.subscriptions.findUnique({ where: { id } })).toMatchObject({
    status: 'active',
    cancel_at_period_end: true,
  });
  // Ohne bezahlte Zeit endet sie gleich.
  await h.db.subscriptions.update({ where: { id }, data: { status: 'past_due' } });
  await run();
  expect(ended).toEqual(['sub_1']);
  expect((await mira.request('DELETE', '/v1/me/deletion')).statusCode).toBe(204);
  expect(await isClosing(h.db, mira.id)).toBe(false);
});
