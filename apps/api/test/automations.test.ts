import { runDueAutomations } from '@aera/db/automations';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

const path = '/v1/automations';
const message = (text = 'Hallo {name}', delay_hours = 0) => ({ type: 'message', delay_hours, text });
const rule = (more: object = {}) => ({
  name: 'Danke fürs Folgen',
  trigger: 'followed',
  tier_ids: [],
  item_ids: [],
  once: false,
  enabled: true,
  steps: [message()],
  ...more,
});

it('legt Automationen an, ändert und löscht sie (ST-8)', async () => {
  const c = await creator(h);
  expect((await c.request('GET', path)).json()).toEqual({ items: [], limit: 20 });
  const created = await c.request('POST', path, rule({ steps: [message('Zwei', 48), message(' Eins ')] }));
  expect(created.statusCode).toBe(201);
  const { id, ...view } = created.json();
  expect(view).toMatchObject({
    trigger: 'followed',
    steps: [message('Eins'), message('Zwei', 48)],
    runs: { done: 0, waiting: 0, failed: 0 },
  });
  const off = await c.request('PUT', `${path}/${id}`, rule({ enabled: false }));
  expect(off.json()).toMatchObject({ id, enabled: false, steps: [message()] });
  expect((await c.request('GET', path)).json().items).toHaveLength(1);
  expect((await c.request('DELETE', `${path}/${id}`)).statusCode).toBe(204);
  expect((await c.request('DELETE', `${path}/${id}`)).statusCode).toBe(404);
});

it('prüft Bedingungen und Ziele', async () => {
  const c = await creator(h);
  const other = await creator(h);
  const post = async (more: object) => code(await c.request('POST', path, rule(more)));
  const access = (resource_id: string, more: object = {}) => ({
    steps: [{ type: 'access', delay_hours: 0, resource_type: 'post', resource_id, days: 7 }],
    ...more,
  });
  expect((await post({ steps: [] }))[0]).toBe(422);
  expect((await post({ name: '  ' }))[0]).toBe(422);
  expect((await post({ trigger: 'member_started', tier_ids: [other.postId] }))[0]).toBe(422);
  expect((await post({ tier_ids: [c.postId] }))[0]).toBe(422);
  expect((await post({ trigger: 'tipped', item_ids: [c.postId] }))[0]).toBe(422);
  expect((await post({ trigger: 'purchased', item_ids: [other.postId] }))[0]).toBe(422);
  expect((await post(access(other.postId)))[0]).toBe(422);

  // Verschwindet das Angebot, lässt sich die Automation noch ausschalten, aber nicht mehr einschalten.
  const { id } = (await c.request('POST', path, rule(access(c.postId)))).json();
  await h.db.posts.update({ where: { id: c.postId }, data: { deleted_at: new Date() } });
  const put = async (enabled: boolean) =>
    (await c.request('PUT', `${path}/${id}`, rule(access(c.postId, { enabled })))).statusCode;
  expect(await put(false)).toBe(200);
  expect(await put(true)).toBe(422);

  await h.db.automations.createMany({
    data: Array.from({ length: 19 }, () => ({
      creator_id: c.id,
      kind: 'custom',
      name: 'x',
      trigger: 'followed',
    })),
  });
  expect(await post({})).toEqual([409, 'automation_limit']);
});

it('wirkt beim ersten Folgen, nicht beim Ändern der Einstellung', async () => {
  const c = await creator(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
  const early = await fan(h, 'Noa');
  const lea = await fan(h, 'Lea');
  const follow = (who: typeof lea, email_opt_in = false) =>
    who.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in });
  await follow(early);
  const { id } = (await c.request('POST', path, rule())).json();
  await follow(early, true);
  await follow(lea);
  await follow(lea, true);
  await runDueAutomations(h.db, (err) => {
    throw err;
  });
  expect((await c.request('GET', path)).json().items).toMatchObject([
    { id, runs: { done: 1, waiting: 0, failed: 0 } },
  ]);
  const sent = await h.db.messages.findMany({ where: { creator_id: c.id } });
  expect(sent.map((m) => [m.body, m.automatic])).toEqual([['Hallo Lea', true]]);
});

it('verwirft Geplantes, wenn der Auslöser wechselt', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  const { id } = (await c.request('POST', path, rule({ steps: [message('Später', 24)] }))).json();
  await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
  const same = await c.request('PUT', `${path}/${id}`, rule({ steps: [message('Neu', 24)] }));
  expect(same.json().runs.waiting).toBe(1);
  const changed = await c.request('PUT', `${path}/${id}`, rule({ trigger: 'tipped' }));
  expect(changed.json().runs.waiting).toBe(0);
});
