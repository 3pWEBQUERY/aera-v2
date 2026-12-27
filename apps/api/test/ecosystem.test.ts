import { beforeAll, afterAll, expect, it } from 'vitest';
import { blank } from '@aera/core/episodes';
import { defaults } from '@aera/core/ecosystem';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60000);
afterAll(() => h?.close());

it('trennt private Pläne und öffentliches Ziel und entwertet nur geänderte Anleitungen', async () => {
  const c = await creator(h),
    a = await fan(h),
    b = await fan(h);
  const content = {
    ...blank('cooking'),
    title: 'Pilzrisotto',
    steps: [{ title: 'Reis', note: '', link: '', image: null, amount: 150, unit: 'g', seconds: 0 }],
  };
  const result = await c.request('POST', '/v1/episodes/save', { prior: null, content, publish: true });
  expect(result.statusCode, result.body).toBe(200);
  const { id } = result.json();
  const setup = await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, challenge_goal: 4 });
  expect(setup.statusCode, setup.body).toBe(200);
  const path = '/v1/episodes/read?handle=' + c.handle + '&id=' + id;
  const payload = {
    id,
    version: 1,
    revision: 0,
    done: [0],
    servings: 4,
    planned_on: '2027-03-05',
    note: 'Nur für uns',
  };
  const save = (more: object = {}) => a.request('POST', '/v1/episodes/progress', { ...payload, ...more });
  expect((await save({ done: [1] })).statusCode).toBe(422);
  const responses = await Promise.all([save(), save()]);
  expect(responses.map((x) => x.statusCode).sort(), responses.map((x) => x.body).join()).toEqual([200, 409]);
  const personal = await a.request('GET', '/v1/me/fan-pass');
  expect(personal.statusCode, personal.body).toBe(200);
  expect(personal.json().saved[0]).toMatchObject({
    id,
    done: [0],
    note: payload.note,
    servings: 4,
    completed_at: expect.any(String),
  });
  expect((await b.request('GET', '/v1/me/fan-pass')).json().saved).toEqual([]);
  expect((await b.request('GET', path)).json()).toMatchObject({
    progress: null,
    challenge: { goal: 4, count: 1 },
  });
  const studio = await c.request('GET', '/v1/ecosystem/studio');
  expect(studio.json().activity).toMatchObject([{ id, saved: 1, completed: 1 }]);
  expect(studio.body).not.toContain(payload.note);
  expect((await b.request('POST', '/v1/episodes/forget', { id, revision: 1 })).statusCode).toBe(404);
  const updated = await c.request('POST', '/v1/episodes/save', {
    prior: { id, version: 1 },
    publish: true,
    content: { ...content, servings: 5 },
  });
  expect(updated.statusCode, updated.body).toBe(200);
  expect((await a.request('GET', path)).json()).toMatchObject({
    progress: { done: [], note: payload.note, changed: true, completed_at: null },
    challenge: { count: 0 },
  });
  expect((await save({ revision: 1 })).statusCode).toBe(409);
  expect((await a.request('POST', '/v1/episodes/forget', { id, revision: 1 })).statusCode).toBe(200);
  expect((await a.request('GET', '/v1/me/fan-pass')).json().saved).toEqual([]);
});

it('veröffentlicht nur gewählte Daten und schützt Kennzeichnungen und Revisionen', async () => {
  const c = await creator(h),
    other = await creator(h);
  const path = '/v1/sponsoring/kit?handle=' + c.handle;
  const visit = () => h.app.inject({ method: 'GET', url: path });
  expect((await visit()).statusCode).toBe(404);
  const setup = { ...defaults, pitch: 'Reportagen aus Zürich', listed: true };
  const update = (more: object) => c.request('PUT', '/v1/ecosystem/setup', { ...setup, ...more });
  expect((await update({})).statusCode).toBe(200);
  expect((await update({})).statusCode).toBe(409);
  expect((await visit()).json()).toMatchObject({
    pitch: setup.pitch,
    stats: null,
    channels: [],
    packages: [],
  });
  expect((await update({ revision: 1, show_stats: true })).statusCode).toBe(200);
  expect((await visit()).json().stats).toMatchObject({ posts: 1, followers: 0 });
  const pdf = await h.app.inject({ method: 'GET', url: '/v1/sponsoring/kit.pdf?lang=en&handle=' + c.handle });
  expect(pdf.statusCode).toBe(200);
  expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  const mark = { post_id: c.postId, name: 'Café' };
  expect((await other.request('PUT', '/v1/ecosystem/disclosure', mark)).statusCode).toBe(404);
  expect((await c.request('PUT', '/v1/ecosystem/disclosure', mark)).statusCode).toBe(200);
  expect((await c.request('GET', '/v1/ecosystem/studio')).json().posts[0].sponsor_name).toBe(mark.name);
  expect((await update({ revision: 2, listed: false })).statusCode).toBe(200);
  expect((await visit()).statusCode).toBe(404);
});

it('beschränkt Erweiterungen auf einzelne Leserechte und sperrt widerrufene Schlüssel', async () => {
  const c = await creator(h),
    other = await creator(h);
  for (const scope of ['activity', 'profile', 'episodes']) {
    const issued = await c.request('POST', '/v1/extensions/create', { name: 'Anzeige', scopes: [scope] });
    expect(issued.statusCode, issued.body).toBe(200);
    const { id, token } = issued.json();
    const feed = () =>
      h.app.inject({
        method: 'GET',
        url: '/v1/extensions/feed',
        headers: { authorization: 'Bearer ' + token },
      });
    const res = await feed();
    expect(res.statusCode, res.body).toBe(200);
    expect(Object.keys(res.json()).sort()).toEqual([scope, 'version']);
    expect((await c.request('GET', '/v1/ecosystem/studio')).body).not.toContain(token);
    expect((await other.request('POST', '/v1/extensions/revoke', { id })).statusCode).toBe(404);
    expect((await c.request('POST', '/v1/extensions/revoke', { id })).statusCode).toBe(200);
    expect((await feed()).statusCode).toBe(401);
  }
});
