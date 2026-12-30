import { randomUUID } from 'node:crypto';
import type { AstraTurn } from '@aera/core/assistant';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({ draftAI: true });
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => h?.close());

const path = '/v1/studio/astra';
const decision = (id: string) => path + '/' + id + '/decision';
const input = { prompt: 'Wie gestalte ich meine Seite?', locale: 'de', source: 'voice', consent: true };
const post = {
  type: 'text',
  title: 'Probe im Studio',
  blocks: [{ kind: 'paragraph', content: { text: 'Komm vorbei!' } }],
};
const action = (area: string, op: string, args: object, target = '') => ({
  area,
  op,
  args: JSON.stringify(args),
  target,
});

/** Nur die Antwort des Modells ersetzen. Alle Studio-Abfragen und Änderungen laufen über die echten Routen. */
function provider(...outputs: object[]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const result = outputs.shift();
    if (!result) return Response.json({ error: { message: 'Interner Anbieterdetailtext' } }, { status: 503 });
    return Response.json({
      object: 'response',
      status: 'completed',
      usage: { input_tokens: 100, output_tokens: 30 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(result) }] }],
    });
  });
}
function proposal(...actions: ReturnType<typeof action>[]) {
  const plan = { answer: 'Hier ist mein Vorschlag.', actions };
  return provider({ answer: '', areas: [...new Set(actions.map((a) => a.area))] }, plan, plan);
}
type Owner = Awaited<ReturnType<typeof creator>>;
async function ask(owner: Owner, prompt: string) {
  const response = await owner.request('POST', path, { ...input, prompt });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<AstraTurn>();
}
async function apply(owner: Owner, id: string) {
  const response = await owner.request('POST', decision(id), { apply: true });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<AstraTurn>();
}

it('verlangt ein eigenes Studio, gültige Sitzung, CSRF und ausdrückliche Einwilligung', async () => {
  const owner = await creator(h);
  const visitor = await fan(h);
  const send = provider();
  expect((await h.browser().request('GET', path)).statusCode).toBe(401);
  expect((await visitor.request('GET', path)).statusCode).toBe(403);
  expect((await visitor.request('POST', path, input)).statusCode).toBe(403);
  expect((await owner.request('POST', path, input, { 'x-csrf-token': undefined })).statusCode).toBe(403);
  expect((await owner.request('POST', path, input, { 'x-workspace': randomUUID() })).statusCode).toBe(409);
  for (const change of [
    { consent: false },
    { prompt: ' ' },
    { prompt: 'a'.repeat(3001) },
    { source: 'audio' },
    { url: '/v1/me' },
  ]) {
    expect((await owner.request('POST', path, { ...input, ...change })).statusCode).toBe(422);
  }
  expect(send).not.toHaveBeenCalled();
  const read = await owner.request('GET', path);
  expect(read.headers['cache-control']).toBe('private, no-store');
  expect(read.json()).toEqual({ available: true, model: 'gpt-6.3-astra', turns: [] });
});

it('verbindet Stimme und Text, speichert den Verlauf nur für den eigenen Creator und löscht ihn auf Wunsch', async () => {
  const owner = await creator(h);
  const other = await creator(h);
  const send = provider(
    { answer: 'Welche Farbe magst du?', areas: [] },
    { answer: 'Wie wäre es mit Blau?', areas: [] },
    { answer: 'Antwort für eine andere Seite', areas: [] },
  );
  const first = await ask(owner, input.prompt);
  expect(first).toMatchObject({
    state: 'answered',
    source: 'voice',
    answer: 'Welche Farbe magst du?',
    steps: [],
    completed: 0,
  });
  const second = (
    await owner.request('POST', path, { ...input, prompt: 'Etwas Kühles.', source: 'text', area: 'website' })
  ).json();
  expect(second).toMatchObject({ source: 'text', state: 'answered' });
  const foreign = await ask(other, 'Andere Unterhaltung');
  const requests = send.mock.calls.map(([url, init]) => {
    expect(String(url)).toBe('http://127.0.0.1:1/v1/responses');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: 'gpt-6.3-astra',
      store: false,
      text: { format: { strict: true, type: 'json_schema' } },
    });
    expect(JSON.stringify(body)).not.toContain(owner.user.email);
    return JSON.parse(body.input);
  });
  expect(requests[1]).toMatchObject({
    message: second.prompt,
    current_area: 'website',
    history: [{ prompt: first.prompt, answer: first.answer, status: first.state }],
  });
  expect(requests[2].history).toEqual([]);
  expect((await owner.request('GET', path)).json().turns).toEqual([first, second]);
  expect((await owner.request('DELETE', path)).statusCode).toBe(204);
  expect((await owner.request('GET', path)).json().turns).toEqual([]);
  expect((await other.request('GET', path)).json().turns).toEqual([foreign]);
});

it('wendet eine mehrteilige Freigabe genau einmal an und lässt den neuen Beitrag im Entwurf', async () => {
  const owner = await creator(h);
  const other = await creator(h);
  await h.db.pages.create({ data: { creator_id: owner.id, kind: 'home' } });
  const bio = 'Musik aus Basel';
  const send = proposal(action('profile', 'edit', { bio }), action('posts', 'create', post));
  const turn = await ask(owner, 'Ändere meine Bio und erstelle einen Beitrag.');
  expect(turn).toMatchObject({
    state: 'pending',
    completed: 0,
    steps: [{ detail: expect.stringContaining(bio) }, { detail: expect.stringContaining(post.title) }],
  });
  expect(turn).not.toHaveProperty('plan');
  const drafts = () => h.db.posts.findMany({ where: { creator_id: owner.id, status: 'draft' } });
  expect(await drafts()).toEqual([]);
  expect((await owner.request('GET', '/v1/creators/me')).json().bio).not.toBe(bio);
  for (const apply of [true, false]) {
    expect((await other.request('POST', decision(turn.id), { apply })).statusCode).toBe(404);
  }
  expect(
    (await owner.request('POST', decision(turn.id), { apply: true, args: { bio: 'Anders' } })).statusCode,
  ).toBe(422);
  expect(
    (await owner.request('POST', decision(turn.id), { apply: true }, { 'x-csrf-token': undefined }))
      .statusCode,
  ).toBe(403);
  const attempts = await Promise.all(
    [true, true].map((apply) => owner.request('POST', decision(turn.id), { apply })),
  );
  expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  const done = attempts.find((r) => r.statusCode === 200)!.json();
  expect(done, done.answer).toMatchObject({ state: 'done', completed: 2 });
  expect((await owner.request('GET', '/v1/creators/me')).json().bio).toBe(bio);
  expect(await drafts()).toMatchObject([{ title: post.title, published_at: null }]);
  expect((await owner.request('GET', path)).json().turns).toMatchObject([
    { id: turn.id, state: 'done', completed: 2 },
  ]);
  expect(send).toHaveBeenCalledTimes(2);
  expect((await h.db.astra_turns.findUniqueOrThrow({ where: { id: turn.id } })).plan).toBeNull();
});

it('richtet das Social-Profil aus der vorhandenen Startseite ein, ohne die Website zu veröffentlichen', async () => {
  const owner = await creator(h);
  await h.db.pages.create({ data: { creator_id: owner.id, kind: 'home' } });
  const social = {
    variant: 'gallery',
    start: 'gallery',
    tabs: [{ key: 'gallery' }, { key: 'feed' }],
    highlights: [],
    coverHeight: 412,
    phoneCoverHeight: 180,
  };
  proposal(
    action('website', 'save', {
      edits: [
        { op: 'set', path: 'pages.home.blocks.old-header.social', value: social },
        { op: 'set', path: 'brand', value: 'Studio am Rhein' },
      ],
    }),
  );
  const turn = await ask(owner, 'Richte mein Social-Profil ein.');
  expect(turn).toMatchObject({ state: 'pending', steps: [{ href: '/studio/website' }] });
  const read = async () => (await owner.request('GET', '/v1/creators/me/website')).json();
  expect(await read()).toMatchObject({ revision: 0, draft: null, live: null });
  expect(await apply(owner, turn.id)).toMatchObject({ state: 'done', completed: 1 });
  const state = await read();
  expect(state).toMatchObject({ revision: 1, draft: { brand: 'Studio am Rhein' }, live: null });
  expect(state.draft.pages[0].blocks[0].social).toEqual(social);
});

it('heftet den ausgewählten Beitrag über die dafür vorgesehene Studio-Route an', async () => {
  const owner = await creator(h);
  proposal(action('posts', 'pin', {}, owner.postId));
  const turn = await ask(owner, 'Hefte Hallo oben an.');
  expect(turn.state).toBe('pending');
  expect(await apply(owner, turn.id)).toMatchObject({ state: 'done', completed: 1 });
  expect((await h.db.posts.findUniqueOrThrow({ where: { id: owner.postId } })).pinned_at).toBeInstanceOf(
    Date,
  );
});

it('verwirft den Vorschlag endgültig und weist spätere Bestätigungen zurück', async () => {
  const owner = await creator(h);
  proposal(action('profile', 'edit', { name: 'Anderer Name' }));
  const turn = await ask(owner, 'Ändere meinen Namen.');
  const url = decision(turn.id);
  expect((await owner.request('POST', url, { apply: false })).json()).toMatchObject({
    state: 'cancelled',
    completed: 0,
  });
  for (const apply of [false, true])
    expect((await owner.request('POST', url, { apply })).statusCode).toBe(409);
  expect((await owner.request('GET', '/v1/creators/me')).json().name).toBe('Mira Vale');
});

it('prüft vor dem ersten Schritt auch den Stand aller folgenden Schritte', async () => {
  const owner = await creator(h);
  await h.db.pages.create({ data: { creator_id: owner.id, kind: 'home' } });
  proposal(action('posts', 'create', post), action('profile', 'edit', { bio: 'Vorschlag' }));
  const turn = await ask(owner, 'Mach beides.');
  expect((await owner.request('PATCH', '/v1/creators/me', { bio: 'Von Hand geändert' })).statusCode).toBe(
    200,
  );
  expect(await apply(owner, turn.id)).toMatchObject({ state: 'failed', completed: 0 });
  expect((await owner.request('GET', '/v1/creators/me')).json().bio).toBe('Von Hand geändert');
  expect(await h.db.posts.count({ where: { creator_id: owner.id } })).toBe(1);
});

it('lehnt fremde Kennungen, erfundene Aktionen und ungültige Felder schon beim Planen ab', async () => {
  const owner = await creator(h);
  const other = await creator(h);
  for (const bad of [
    action('posts', 'edit', { title: 'Falsch' }, other.postId),
    action('posts', 'edit', { title: 'Falsch' }, '../me'),
    action('profile', 'https://example.test/update', { bio: 'Falsch' }),
    action('profile', 'edit', { owner_user_id: other.user.id }),
    action('profile', 'constructor', {}),
  ]) {
    const send = proposal(bad);
    const turn = await ask(owner, 'Bitte einrichten.');
    expect(turn).toMatchObject({ state: 'answered', steps: [] });
    expect(send.mock.calls.every(([url]) => String(url) === 'http://127.0.0.1:1/v1/responses')).toBe(true);
    send.mockRestore();
  }
  const send = provider({ answer: '', areas: ['https://example.test/other'] });
  const res = await owner.request('POST', path, input);
  expect(res.statusCode).toBe(503);
  expect(send).toHaveBeenCalledTimes(1);
  expect((await h.db.posts.findUniqueOrThrow({ where: { id: other.postId } })).title).toBe('Hallo');
  expect(await h.db.astra_turns.count({ where: { creator_id: owner.id, state: 'pending' } })).toBe(0);
});

it('speichert keine unvollständigen Antworten und gibt keine internen Fehlermeldungen weiter', async () => {
  const owner = await creator(h);
  const send = provider({ answer: '', areas: [], secret: 'intern' });
  for (let i = 0; i < 2; i++) {
    const res = await owner.request('POST', path, input);
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain('intern');
    expect(res.body).not.toContain('Anbieterdetailtext');
  }
  expect(send).toHaveBeenCalledTimes(2);
  expect((await owner.request('GET', path)).json().turns).toEqual([]);
});

it('lässt auch eine freigeschaltete Redaktion weder den Verlauf lesen noch Aufträge bestätigen', async () => {
  const owner = await creator(h);
  const member = await fan(h, 'Tom');
  await h.db.creator_plans.create({
    data: { creator_id: owner.id, plan_code: 'pro', status: 'active', stripe_subscription_id: 'sub_astra' },
  });
  await h.db.creator_members.create({
    data: {
      creator_id: owner.id,
      user_id: member.user.id,
      email: member.user.email,
      roles: ['editorial'],
      invited_by: owner.user.id,
      accepted_at: new Date(),
    },
  });
  await h.db.sessions.updateMany({
    where: { user_id: member.user.id },
    data: { mfa_verified_at: new Date(), team_creator_id: owner.id },
  });
  expect((await member.request('GET', '/v1/posts')).statusCode).toBe(200);
  proposal(action('profile', 'edit', { name: 'Privater Vorschlag' }));
  const turn = await ask(owner, 'Meine neue Seite');
  expect((await member.request('GET', path)).statusCode).toBe(403);
  expect((await member.request('POST', path, input)).statusCode).toBe(403);
  expect((await member.request('POST', decision(turn.id), { apply: true })).statusCode).toBe(403);
  expect((await member.request('DELETE', path)).statusCode).toBe(403);
  expect((await owner.request('GET', path)).json().turns).toEqual([turn]);
});

it('kann einen abgelaufenen Vorschlag nicht mehr ausführen und entfernt seinen gespeicherten Plan', async () => {
  const owner = await creator(h);
  proposal(action('profile', 'edit', { name: 'Alter Vorschlag' }));
  const turn = await ask(owner, 'Passe den Namen an.');
  const where = { id: turn.id };
  await h.db.astra_turns.update({ where, data: { created_at: new Date(Date.now() - 31 * 60_000) } });
  expect((await owner.request('POST', decision(turn.id), { apply: true })).statusCode).toBe(409);
  expect((await owner.request('GET', path)).json().turns).toMatchObject([
    { state: 'cancelled', completed: 0 },
  ]);
  expect((await h.db.astra_turns.findUniqueOrThrow({ where })).plan).toBeNull();
});

it('meldet nach einem Teilfehler den tatsächlichen Fortschritt und wiederholt keine Schritte', async () => {
  const owner = await creator(h);
  await h.db.pages.create({ data: { creator_id: owner.id, kind: 'home' } });
  // Ein fehlender Link ist erst bei der inhaltlichen Prüfung der Beitragsroute ein Fehler.
  proposal(
    action('posts', 'create', post),
    action('posts', 'create', { type: 'link', title: 'Ohne URL' }),
    action('profile', 'edit', { name: 'Später' }),
  );
  const turn = await ask(owner, 'Erstelle zwei Beiträge und ändere den Namen.');
  expect(turn.state).toBe('pending');
  expect(await apply(owner, turn.id)).toMatchObject({ state: 'failed', completed: 1 });
  expect((await owner.request('POST', decision(turn.id), { apply: true })).statusCode).toBe(409);
  expect(await h.db.posts.count({ where: { creator_id: owner.id, status: 'draft' } })).toBe(1);
  expect((await owner.request('GET', '/v1/creators/me')).json().name).toBe('Mira Vale');
});

it('nimmt Spracheingaben und Freigaben von der Creator-Seite an und lehnt fremde Ursprünge ab', async () => {
  const owner = await creator(h);
  const fromPage = { origin: 'https://' + owner.handle + '.aera.example' };
  const unrelated = { origin: 'https://other.example' };
  const bio = 'Live aus Zürich';
  const send = proposal(action('profile', 'edit', { bio }));
  expect((await owner.request('POST', path, input, unrelated)).statusCode).toBe(403);
  expect(send).not.toHaveBeenCalled();
  const turn = (
    await owner.request('POST', path, { ...input, prompt: 'Passe die Bio an.' }, fromPage)
  ).json<AstraTurn>();
  expect(turn).toMatchObject({ source: 'voice', state: 'pending' });
  const route = decision(turn.id);
  expect((await owner.request('POST', route, { apply: true }, unrelated)).statusCode).toBe(403);
  expect((await owner.request('POST', route, { apply: true }, fromPage)).json()).toMatchObject({
    state: 'done',
    completed: 1,
  });
  expect((await owner.request('GET', '/v1/creators/me')).json().bio).toBe(bio);
});

it('beachtet das Tageslimit und eine Deaktivierung zwischen Vorschlag und Freigabe', async () => {
  const owner = await creator(h);
  const send = proposal(action('profile', 'edit', { name: 'Kein Zugriff' }));
  const turn = await ask(owner, 'Bitte ändere meinen Namen.');
  const where = { feature: 'astra' };
  const usage = await h.db.ai_usage_daily.aggregate({ where, _sum: { requests: true } });
  expect(usage._sum.requests).toBeGreaterThanOrEqual(2);
  await h.db.ai_settings.create({
    data: { ...where, model: 'gpt-6.3-astra', daily_limit: 1, enabled: true, revision: 1 },
  });
  try {
    expect((await owner.request('GET', path)).json().available).toBe(false);
    expect((await owner.request('POST', path, input)).statusCode).toBe(429);
    await h.db.ai_settings.update({ where, data: { enabled: false, revision: 2 } });
    expect((await owner.request('POST', path, input)).statusCode).toBe(409);
    expect(await apply(owner, turn.id)).toMatchObject({ state: 'failed', completed: 0 });
    expect((await owner.request('GET', '/v1/creators/me')).json().name).toBe('Mira Vale');
    expect(send).toHaveBeenCalledTimes(2);
  } finally {
    await h.db.ai_settings.delete({ where });
  }
});

it('kann die aktuellen Studio-Formate aller freigegebenen Bereiche vor der Planung lesen', async () => {
  const { areas } = await import('../src/lib/astra-tools');
  const keys = areas.split('\n').map((line) => line.split(' = ')[0]!);
  const owner = await creator(h);
  await h.db.pages.createMany({
    data: [
      { creator_id: owner.id, kind: 'home' },
      { creator_id: owner.id, kind: 'links' },
    ],
  });
  for (let i = 0; i < keys.length; i += 5) {
    const names = keys.slice(i, i + 5);
    const send = provider({ answer: '', areas: names }, { answer: 'Überblick', actions: [] });
    const response = await owner.request('POST', path, input);
    expect(response.statusCode, names.join(' ') + ' ' + response.body).toBe(200);
    const data = JSON.parse(JSON.parse(String(send.mock.calls[1]?.[1]?.body)).input);
    expect(data.context).toHaveLength(names.length);
    for (const [i, s] of (data.context as string[]).entries()) {
      expect(s, names[i]).toMatch(/(?:args=|Website op=save)/);
      expect(s).not.toContain(owner.user.email);
    }
    send.mockRestore();
  }
});

it('behält weitere Texte der gewählten Sprache bei und erkennt Änderungen vor der Freigabe', async () => {
  const owner = await creator(h);
  await h.db.creators.update({ where: { id: owner.id }, data: { bio: 'Hallo', locale: 'de' } });
  await h.db.pages.create({ data: { creator_id: owner.id, kind: 'home', seo_title: 'Kurse' } });
  const key = { creator_id: owner.id, locale: 'fr' };
  const where = { creator_id_locale: key };
  await h.db.page_translations.create({ data: { ...key, is_published: true, texts: { Kurse: 'Cours' } } });
  const plan = action('languages', 'edit', {
    locale: 'fr',
    is_published: true,
    texts: [{ source: 'Hallo', text: 'Bonjour' }],
  });
  const send = proposal(plan);
  const turn = await ask(owner, 'Übersetze meine Bio ins Französische.');
  expect(await apply(owner, turn.id)).toMatchObject({ state: 'done' });
  expect((await h.db.page_translations.findUniqueOrThrow({ where })).texts).toEqual({
    Kurse: 'Cours',
    Hallo: 'Bonjour',
  });
  send.mockRestore();
  proposal(plan);
  const second = await ask(owner, 'Übersetze noch einmal.');
  await h.db.page_translations.update({ where, data: { texts: { Kurse: 'Ateliers' } } });
  expect(await apply(owner, second.id)).toMatchObject({ state: 'failed', completed: 0 });
  expect((await h.db.page_translations.findUniqueOrThrow({ where })).texts).toEqual({ Kurse: 'Ateliers' });
});
