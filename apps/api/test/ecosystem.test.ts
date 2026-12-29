import { beforeAll, afterAll, expect, it } from 'vitest';
import { addDays, toLocal } from '@aera/core/time';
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

it('veröffentlicht Besuchszahlen nur nach Freigabe und zählt jedes aktive Mitglied einmal', async () => {
  const c = await creator(h),
    user = await fan(h);
  const path = '/v1/sponsoring/kit?handle=' + c.handle;
  const kit = async () => (await h.app.inject({ method: 'GET', url: path })).json();
  const update = (revision: number, show_audience: boolean) =>
    c.request('PUT', '/v1/ecosystem/setup', {
      ...defaults,
      pitch: 'Alpen',
      listed: true,
      revision,
      show_audience,
    });
  const today = toLocal(new Date(), 'Europe/Zurich').day;
  const day = (n: number) => new Date(addDays(today, -n));
  for (const n of [0, 1, 30, 31]) {
    await h.db.analytics_daily.create({
      data: { creator_id: c.id, metric: 'visits', day: day(n), value: 5n },
    });
    await h.db.member_activity.create({ data: { creator_id: c.id, user_id: user.user.id, day: day(n) } });
  }
  expect((await update(0, false)).statusCode).toBe(200);
  expect(await kit()).not.toHaveProperty('audience');
  expect((await update(1, true)).statusCode).toBe(200);
  expect((await kit()).audience).toEqual({
    from: addDays(today, -30),
    to: addDays(today, -1),
    visits: 10,
    members: 1,
  });
  expect((await update(2, false)).statusCode).toBe(200);
  expect(await kit()).not.toHaveProperty('audience');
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

it('liefert alle 15 Kombinationen über HTTP und beendet jede Freigabe beim Widerruf', async () => {
  const origin = await h.app.listen({ host: '127.0.0.1', port: 0 });
  const scopes = ['profile', 'episodes', 'activity', 'sponsoring'];
  // Zwei unabhängige Konten mit jeweils eigenem Media-Kit.
  const creators = [await creator(h), await creator(h)];
  for (const c of creators) {
    const setup = await c.request('PUT', '/v1/ecosystem/setup', {
      ...defaults,
      listed: true,
      pitch: 'Angebot von ' + c.handle,
      show_stats: true,
    });
    expect(setup.statusCode).toBe(200);
    const saved = await c.request('POST', '/v1/episodes/save', {
      prior: null,
      content: {
        ...blank('cooking'),
        title: 'Folge von ' + c.handle,
        steps: [{ title: 'Reis', note: '', link: '', image: null, amount: 25, unit: 'g', seconds: 0 }],
      },
      publish: true,
    });
    expect(saved.statusCode, saved.body).toBe(200);
  }
  for (let mask = 1; mask < 16; mask++) {
    const c = creators[mask % 2]!;
    const granted = scopes.filter((_, i) => mask & (1 << i));
    const issued = await c.request('POST', '/v1/extensions/create', { name: 'App ' + mask, scopes: granted });
    expect(issued.statusCode).toBe(200);
    expect(issued.headers['cache-control']).toContain('no-store');
    const { id, token } = issued.json();
    const feed = () =>
      fetch(origin + '/v1/extensions/feed', { headers: { authorization: 'Bearer ' + token } });
    const result = await feed();
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toContain('no-store');
    const data = await result.json();
    expect(data).toEqual({
      version: 1,
      ...(granted.includes('profile') && {
        profile: { name: 'Mira Vale', handle: c.handle, url: 'https://' + c.handle + '.aera.example' },
      }),
      ...(granted.includes('episodes') && {
        episodes: [
          {
            id: expect.any(String),
            title: 'Folge von ' + c.handle,
            field: 'cooking',
            live: false,
            url: expect.stringContaining('https://' + c.handle + '.aera.example/serie/'),
          },
        ],
      }),
      ...(granted.includes('activity') && {
        activity: { saved: 0, completed: 0, followers: 0, posts: 1, episodes: 1 },
      }),
      ...(granted.includes('sponsoring') && {
        sponsoring: {
          url: 'https://sponsoring.aera.example/kit/' + c.handle,
          pitch: 'Angebot von ' + c.handle,
          fields: [],
          packages: [],
        },
      }),
    });
    const studio = await c.request('GET', '/v1/ecosystem/studio');
    expect(studio.json().apps).toMatchObject([{ id, last_used_at: expect.any(String) }]);
    expect(studio.body).not.toContain(token);
    if (mask === 15) {
      expect((await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, revision: 1 })).statusCode).toBe(
        200,
      );
      const hidden = await (await feed()).json();
      expect(hidden).toMatchObject({ sponsoring: null, profile: { handle: c.handle } });
      await h.db.creators.update({ where: { id: c.id }, data: { status: 'draft' } });
      expect((await feed()).status).toBe(401);
      await h.db.creators.update({ where: { id: c.id }, data: { status: 'published' } });
    }
    expect((await c.request('POST', '/v1/extensions/revoke', { id })).statusCode).toBe(200);
    expect((await feed()).status).toBe(401);
  }
}, 30000);

it('filtert nur veröffentlichte Media-Kits nach Branche und wörtlichen Suchbegriffen', async () => {
  const c = await creator(h);
  await h.db.creators.update({ where: { id: c.id }, data: { creator_types: ['gaming', 'streamer'] } });
  const list = async (query: string) => (await c.request('GET', '/v1/sponsoring?' + query)).json().items;
  const query = 'field=gaming&q=%40' + c.handle;
  expect(await list(query)).toEqual([]);
  expect(
    (await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, listed: true, pitch: 'Gaming aus Bern' }))
      .statusCode,
  ).toBe(200);
  expect(await list(query)).toMatchObject([{ handle: c.handle }]);
  expect(await list('field=streamer&q=bern')).toMatchObject([{ handle: c.handle }]);
  expect(await list('field=video&q=bern')).toEqual([]);
  expect(await list('field=gaming&q=%25')).toEqual([]);
  expect((await c.request('GET', '/v1/sponsoring?field=unknown')).statusCode).toBe(400);
  expect((await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, revision: 1 })).statusCode).toBe(200);
  expect(await list(query)).toEqual([]);
});

it('wechselt einen Schlüssel nur einmal und erhält Namen und Rechte', async () => {
  const c = await creator(h),
    other = await creator(h);
  const initial = (
    await c.request('POST', '/v1/extensions/create', { name: 'Regie', scopes: ['episodes', 'profile'] })
  ).json();
  const path = '/v1/extensions/rotate';
  const read = (token: string) =>
    h.app.inject({
      method: 'GET',
      url: '/v1/extensions/feed',
      headers: { authorization: 'Bearer ' + token },
    });
  expect((await other.request('POST', path, { id: initial.id })).statusCode).toBe(404);
  expect((await read(initial.token)).statusCode).toBe(200);
  const attempts = await Promise.all([1, 2].map(() => c.request('POST', path, { id: initial.id })));
  expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 404]);
  const success = attempts.find((r) => r.statusCode === 200)!;
  expect(success.headers['cache-control']).toContain('no-store');
  const next = success.json();
  expect(next.id).not.toBe(initial.id);
  expect((await read(initial.token)).statusCode).toBe(401);
  expect((await read(next.token)).json()).toMatchObject({
    version: 1,
    profile: { handle: c.handle },
    episodes: [],
  });
  const studio = (await c.request('GET', '/v1/ecosystem/studio')).json();
  expect(studio.apps).toMatchObject([{ id: next.id, name: 'Regie', scopes: ['episodes', 'profile'] }]);
});

it('steuert öffentliche Mitmachtafeln getrennt von Stimmen, privaten Fortschritten und anderen Studios', async () => {
  const c = await creator(h),
    other = await creator(h),
    viewer = await fan(h);
  const content = {
    ...blank('art'),
    title: 'Im Atelier',
    question: 'Welche Farbe?',
    choices: ['Rot', 'Blau'],
    steps: [{ title: 'Mischen', note: '', link: '', image: null, amount: 0, unit: '', seconds: 0 }],
  };
  const saved = await c.request('POST', '/v1/episodes/save', { prior: null, content, publish: true });
  const { id } = saved.json();
  const source = '/v1/episodes/panel?handle=' + c.handle;
  const read = async () => (await viewer.request('GET', source)).json().panel;
  const endpoint = '/v1/episodes/panel';
  const send = (payload: object) => c.request('POST', endpoint, { id, version: 2, ...payload });
  const poll = { action: 'display', revision: 0, mode: 'poll' };
  const feature = (enabled: boolean) =>
    c.request('PATCH', '/v1/creators/me/features/stream_tools', { enabled });
  expect((await feature(true)).statusCode).toBe(200);
  const ready = await c.request('GET', '/v1/episodes/studio?view=remote');
  expect(ready.json()).toMatchObject({
    panel: null,
    items: [{ id, live: false, version: 1, title: content.title, votes: [] }],
  });
  expect(ready.headers['cache-control']).toContain('no-store');
  expect((await send({ ...poll, version: 1 })).statusCode).toBe(409);
  expect(
    (await c.request('POST', '/v1/episodes/control', { id, version: 1, action: 'start' })).statusCode,
  ).toBe(200);
  expect(await read()).toBeNull();
  expect((await other.request('POST', endpoint, { id, version: 2, ...poll })).statusCode).toBe(404);
  expect((await send({ ...poll, mode: 'goal' })).statusCode).toBe(409);
  expect((await send({ ...poll, mode: 'other' })).statusCode).toBe(422);
  const switches = await Promise.all([send(poll), send(poll)]);
  expect(switches.map((x) => x.statusCode).sort()).toEqual([200, 409]);
  const vote = (version: number) => viewer.request('POST', '/v1/episodes/vote', { id, version, choice: 1 });
  expect((await vote(2)).statusCode).toBe(200);
  const live = await viewer.request('GET', source);
  expect(live.headers['cache-control']).toContain('no-store');
  expect(live.json().panel).toEqual({
    id,
    handle: c.handle,
    title: content.title,
    mode: 'poll',
    closed: false,
    question: content.question,
    choices: [
      { label: 'Rot', votes: 0 },
      { label: 'Blau', votes: 1 },
    ],
    url: expect.stringContaining('/serie/' + id + '#abstimmung'),
  });
  expect((await send({ action: 'voting', revision: 1, closed: true })).statusCode).toBe(200);
  expect((await vote(3)).statusCode).toBe(409);
  expect((await read()).closed).toBe(true);
  expect((await send({ action: 'voting', revision: 2, version: 3, closed: false })).statusCode).toBe(200);
  expect((await vote(3)).statusCode).toBe(409);
  expect((await vote(4)).statusCode).toBe(200);
  expect((await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, challenge_goal: 6 })).statusCode).toBe(
    200,
  );
  const progress = await viewer.request('POST', '/v1/episodes/progress', {
    id,
    version: 4,
    revision: 0,
    done: [0],
    servings: 2,
    planned_on: null,
    note: 'Privat',
  });
  expect(progress.statusCode, progress.body).toBe(200);
  expect((await send({ ...poll, mode: 'goal', revision: 3, version: 4 })).statusCode).toBe(200);
  expect(await read()).toEqual({
    id,
    handle: c.handle,
    title: content.title,
    mode: 'goal',
    goal: 6,
    count: 1,
    url: expect.stringContaining('#mitmachen'),
  });
  const remote = await c.request('GET', '/v1/episodes/studio?view=remote');
  expect(remote.statusCode).toBe(200);
  expect(Object.keys(remote.json()).sort()).toEqual(['handle', 'items', 'online', 'panel', 'stream']);
  expect(remote.json()).toMatchObject({
    panel: { id, mode: 'goal', revision: 4, challenge: { goal: 6, count: 1 } },
    items: [{ id, live: true, title: content.title, version: 4 }],
  });
  expect((await c.request('GET', '/v1/episodes/studio')).json().panel).toEqual({
    id,
    mode: 'goal',
    revision: 4,
    challenge: { goal: 6, count: 1 },
  });
  expect((await c.request('PUT', '/v1/ecosystem/setup', { ...defaults, revision: 1 })).statusCode).toBe(200);
  expect(await read()).toBeNull();
  expect((await send({ ...poll, mode: 'episode', revision: 4, version: 4 })).statusCode).toBe(200);
  expect(await read()).toEqual({
    id,
    handle: c.handle,
    title: content.title,
    mode: 'episode',
    url: expect.stringContaining('/serie/' + id),
  });
  expect((await feature(false)).statusCode).toBe(200);
  expect(await read()).toBeNull();
  expect((await send({ ...poll, revision: 5, version: 4 })).statusCode).toBe(409);
  expect((await send({ ...poll, mode: null, revision: 5, version: 4 })).statusCode).toBe(200);
  await feature(true);
  expect(await read()).toBeNull();
  expect((await send({ ...poll, revision: 6, version: 4 })).statusCode).toBe(200);
  expect(
    (await c.request('POST', '/v1/episodes/control', { id, version: 4, action: 'end' })).statusCode,
  ).toBe(200);
  expect(await read()).toBeNull();
  expect((await h.db.creator_episodes.findUniqueOrThrow({ where: { id } })).live_panel).toBeNull();
  expect((await c.request('GET', '/v1/episodes/studio?view=remote')).json()).toMatchObject({
    items: [],
    panel: null,
  });
});
