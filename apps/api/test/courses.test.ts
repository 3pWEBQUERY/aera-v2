import { randomUUID } from 'node:crypto';
import { completeOrder } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

const DAY = 24 * 3600_000;
let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
const newEmail = () => `kurs${++count}@example.com`;
const price = (amount_minor: number) => ({
  currency: 'CHF',
  model: 'fixed',
  amount_minor,
  billing_interval: 'once',
});
const text = (value: string) => [{ kind: 'paragraph', content: { text: value } }];
const quiz = {
  pass_percent: 50,
  questions: [
    {
      question: 'Was ist warm?',
      answers: [
        { text: 'Rot', correct: true },
        { text: 'Blau', correct: false },
      ],
    },
    {
      question: 'Was sind Grundfarben?',
      answers: [
        { text: 'Gelb', correct: true },
        { text: 'Grün', correct: false },
        { text: 'Rot', correct: true },
      ],
    },
  ],
};

/** Creator mit eingerichteter Auszahlung und einer Stufe. */
async function creator() {
  const handle = `kurs${++count}`;
  const owner = await h.db.users.create({ data: { email: `${handle}@example.com` } });
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
    },
  });
  await h.db.pages.create({ data: { creator_id: id, kind: 'home' } });
  await h.db.themes.create({ data: { creator_id: id } });
  await h.db.creator_features.create({ data: { creator_id: id, feature: 'memberships', enabled: true } });
  const tier = await h.db.tiers.create({
    data: { creator_id: id, name: 'Atelier', rank: 1, status: 'published' },
  });
  await h.db.payout_accounts.create({
    data: {
      creator_id: id,
      stripe_account_id: `acct_${handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const client = await h.signIn(owner.email!);
  const send = async (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: object) => {
    const answer = await client.request(method, `/v1${path}`, body);
    expect(answer.statusCode, answer.body).toBeLessThan(300);
    return answer.statusCode === 204 ? null : answer.json();
  };
  const media = (kind: 'video' | 'file') =>
    h.db.media_assets.create({
      data: {
        creator_id: id,
        uploaded_by: owner.id,
        kind,
        purpose: 'content',
        status: 'ready',
        storage_key: `content/${randomUUID()}`,
        file_name: kind === 'video' ? 'stunde.mp4' : 'blatt.pdf',
        mime_type: kind === 'video' ? 'video/mp4' : 'application/pdf',
        size_bytes: 1000,
        duration_ms: kind === 'video' ? 60_000 : null,
      },
    });
  return { id, handle, owner, tier, client, send, media };
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Client = Pick<ReturnType<Harness['browser']>, 'request'>;

/** Kurs mit zwei Modulen: Text und Video, danach ein Quiz. */
async function course(c: Creator, more: object = {}, second: object = {}) {
  const { id } = await c.send('POST', '/courses', { name: 'Farben sehen', prices: [price(4900)] });
  await c.send('POST', `/courses/${id}/modules`, { title: 'Grundlagen' });
  const { modules } = await c.send('POST', `/courses/${id}/modules`, { title: 'Prüfung', ...second });
  const video = await c.media('video');
  const add = async (module: number, body: object) =>
    (await c.send('POST', `/courses/${id}/lessons`, { module_id: modules[module].id, ...body })).id as string;
  const intro = await add(0, { kind: 'text', title: 'Willkommen', blocks: text('Nur für Teilnehmer') });
  const watch = await add(0, { kind: 'video', title: 'Licht', media_id: video.id });
  const test = await add(1, { kind: 'quiz', title: 'Farbtest', quiz });
  const view = await c.send('PATCH', `/courses/${id}`, { status: 'published', ...more });
  return { id: id as string, slug: view.slug as string, video, intro, watch, test, view };
}

const buy = (client: Client, c: Creator, item: object, more: object = {}) =>
  client.request(
    'POST',
    '/v1/checkout',
    { creator_id: c.id, currency: 'CHF', age_confirmed: true, withdrawal_waiver: true, item, ...more },
    { 'idempotency-key': randomUUID() },
  );
async function pay(client: Client, c: Creator, item: object) {
  const made = await buy(client, c, item);
  expect(made.statusCode, made.body).toBe(201);
  const { order_id, checkout_token } = made.json();
  await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
  return { order_id: order_id as string, checkout_token: checkout_token as string };
}
const get = async (client: Client, path: string) => {
  const answer = await client.request('GET', `/v1${path}`);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json();
};
const status = async (client: Client, path: string) => (await client.request('GET', `/v1${path}`)).statusCode;
const learn = (id: string, lesson?: string) => `/library/courses/${id}${lesson ? `/lessons/${lesson}` : ''}`;
const join = (c: Creator, email: string, starts_at = new Date()) =>
  h.db.users.findUniqueOrThrow({ where: { email } }).then((user) =>
    h.db.entitlements.create({
      data: {
        creator_id: c.id,
        user_id: user.id,
        resource_type: 'tier',
        resource_id: c.tier.id,
        source_type: 'manual',
        starts_at,
      },
    }),
  );

describe('Aufbau im Studio (K-1)', () => {
  it('erscheint erst mit einer Lektion und einem Weg hinein', async () => {
    const c = await creator();
    const { id, status: first } = await c.send('POST', '/courses', { name: 'Leer' });
    expect(first).toBe('draft');
    const publish = async () => {
      const answer = await c.client.request('PATCH', `/v1/courses/${id}`, { status: 'published' });
      return answer.statusCode === 200 ? null : answer.json().errors[0].field;
    };
    expect(await publish()).toBe('lessons');
    const { modules } = await c.send('POST', `/courses/${id}/modules`, { title: 'Eins' });
    const lesson = await c.send('POST', `/courses/${id}/lessons`, {
      module_id: modules[0].id,
      kind: 'text',
      title: 'Text',
    });
    expect(await publish()).toBe('prices');
    await c.send('PATCH', `/courses/${id}`, { tier_ids: [c.tier.id] });
    expect(await publish()).toBeNull();
    // Die letzte Lektion eines Kurses, der verkauft wird, lässt sich nicht löschen.
    const gone = await c.client.request('DELETE', `/v1/courses/${id}/lessons/${lesson.id}`);
    expect(code(gone)).toEqual([422, 'invalid_input']);
    expect((await get(c.client, `/courses/${id}/lessons/${lesson.id}`)).title).toBe('Text');
  });

  it('prüft Dateien und Fragen je Art der Lektion', async () => {
    const c = await creator();
    const { id } = await c.send('POST', '/courses', { name: 'Prüfen' });
    const { modules } = await c.send('POST', `/courses/${id}/modules`, { title: 'Eins' });
    const [video, file] = [await c.media('video'), await c.media('file')];
    const foreign = await (await creator()).media('file');
    const add = async (body: object) => {
      const answer = await c.client.request('POST', `/v1/courses/${id}/lessons`, {
        module_id: modules[0].id,
        title: 'Neu',
        ...body,
      });
      return answer.statusCode === 201 ? 'ok' : answer.json().errors[0].field;
    };
    expect(await add({ kind: 'video' })).toBe('media_id');
    expect(await add({ kind: 'video', media_id: file.id })).toBe('media_id');
    expect(await add({ kind: 'file', media_id: foreign.id })).toBe('media_id');
    expect(await add({ kind: 'text', media_id: file.id })).toBe('media_id');
    expect(await add({ kind: 'text', quiz })).toBe('quiz');
    expect(await add({ kind: 'quiz' })).toBe('quiz');
    expect(await add({ kind: 'text', module_id: randomUUID() })).toBe('module_id');
    expect(await add({ kind: 'video', media_id: video.id })).toBe('ok');
    expect(await add({ kind: 'file', media_id: file.id, blocks: text('Zum Ausdrucken') })).toBe('ok');
  });

  it('ordnet Module und Lektionen, auch über Module hinweg', async () => {
    const c = await creator();
    const { id, intro, watch, test, view } = await course(c);
    const [one, two] = view.modules;
    const order = (modules: object[]) => c.client.request('PUT', `/v1/courses/${id}/order`, { modules });
    const answer = await order([
      { id: two.id, lesson_ids: [watch, test] },
      { id: one.id, lesson_ids: [intro] },
    ]);
    expect(answer.json().modules).toMatchObject([
      { id: two.id, lessons: [{ id: watch }, { id: test }] },
      { id: one.id, lessons: [{ id: intro }] },
    ]);
    expect(code(await order([{ id: two.id, lesson_ids: [watch, test] }]))).toEqual([422, 'invalid_input']);
    const twice = [
      { id: two.id, lesson_ids: [watch, watch] },
      { id: one.id, lesson_ids: [intro] },
    ];
    expect(code(await order(twice))).toEqual([422, 'invalid_input']);
  });

  it('ändert Lektionen, Module und Angaben und archiviert den Kurs', async () => {
    const c = await creator();
    const { id, intro, watch, video, test, view } = await course(c);
    const path = `/courses/${id}/lessons`;
    expect(await c.send('PATCH', `${path}/${intro}`, { title: 'Hallo', blocks: text('Neu') })).toMatchObject({
      title: 'Hallo',
      blocks: text('Neu'),
      media: null,
    });
    // Dasselbe Video nochmals zu schicken ist keine Änderung.
    await c.send('PATCH', `${path}/${watch}`, { media_id: video.id });
    expect((await c.client.request('PATCH', `/v1${path}/${test}`, { media_id: video.id })).statusCode).toBe(
      422,
    );
    expect(await c.send('PATCH', `${path}/${test}`, { quiz: { ...quiz, pass_percent: 100 } })).toMatchObject({
      quiz: { pass_percent: 100 },
    });
    const module = `/courses/${id}/modules/${view.modules[1].id}`;
    expect((await c.send('PATCH', module, { release_days: 7 })).modules[1]).toMatchObject({
      release_days: 7,
    });
    const release_at = new Date(Date.now() + DAY).toISOString();
    expect((await c.send('PATCH', module, { release_at })).modules[1]).toMatchObject({
      release_days: null,
      release_at,
    });
    expect((await c.send('PATCH', module, { title: 'Test', release_at: null })).modules[1]).toMatchObject({
      title: 'Test',
      release_at: null,
    });
    const both = await c.client.request('PATCH', `/v1${module}`, { release_days: 1, release_at });
    expect(both.statusCode).toBe(422);
    expect((await c.send('DELETE', module)).modules).toHaveLength(1);
    // Die Adresse bleibt, sobald der Kurs einmal draussen war.
    expect(await c.send('PATCH', `/courses/${id}`, { name: 'Anders' })).toMatchObject({
      slug: 'farben-sehen',
    });
    await c.send('DELETE', `/courses/${id}`);
    expect((await get(c.client, '/courses')).items).toEqual([]);
    expect(await status(c.client, `/creators/${c.handle}/courses/farben-sehen`)).toBe(404);
  });

  it('gehört nur dem Inhaber und verrät Besuchern keinen Inhalt', async () => {
    const c = await creator();
    const { id, slug, intro, watch, test, video } = await course(c);
    const stranger = await creator();
    expect(await status(stranger.client, `/courses/${id}`)).toBe(404);
    const visitor = h.browser();
    const page = await visitor.request('GET', `/v1/creators/${c.handle}/courses/${slug}`);
    expect(page.json()).toMatchObject({
      owned: false,
      lesson_count: 3,
      video_ms: 60_000,
      modules: [
        { title: 'Grundlagen', lessons: [{ title: 'Willkommen' }, { title: 'Licht', duration_ms: 60_000 }] },
        { title: 'Prüfung', lessons: [{ title: 'Farbtest', kind: 'quiz' }] },
      ],
    });
    for (const secret of ['Nur für Teilnehmer', 'correct', intro, watch, test, video.id])
      expect(page.body).not.toContain(secret);
    expect((await get(visitor, `/creators/${c.handle}`)).courses).toMatchObject([{ id, slug }]);
    const paths = (await get(visitor, `/creators/${c.handle}/sitemap`)).items.map(
      (item: { path: string }) => item.path,
    );
    expect(paths).toContain('/kurs/farben-sehen');
    const fan = await h.signIn(newEmail());
    for (const path of [learn(id), learn(id, intro)]) expect(await status(fan, path)).toBe(404);
    expect((await fan.request('POST', `/v1/media/${video.id}/link`)).statusCode).toBe(404);
  });
});

describe('Verkauf (K-4)', () => {
  it('öffnet den Kurs nach dem Kauf und behält ihn nach dem Archivieren', async () => {
    const c = await creator();
    const { id, slug, intro, video } = await course(c);
    const fan = await h.signIn(newEmail());
    const { order_id, checkout_token } = await pay(fan, c, { kind: 'course', id });
    expect(await get(fan, `/checkout/${checkout_token}`)).toMatchObject({
      kind: 'course',
      has_access: true,
      target_path: `/c/${c.handle}/kurs/${slug}`,
    });
    expect((await get(fan, '/orders')).items[0].items).toMatchObject([
      { kind: 'course', label: 'Farben sehen' },
    ]);
    expect(await get(fan, `/creators/${c.handle}/courses/${slug}`)).toMatchObject({ owned: true });
    expect(code(await buy(fan, c, { kind: 'course', id }))).toEqual([409, 'already_owned']);
    expect((await get(fan, learn(id, intro))).blocks).toEqual(text('Nur für Teilnehmer'));
    expect((await fan.request('POST', `/v1/media/${video.id}/link`)).statusCode).toBe(200);
    await c.send('DELETE', `/courses/${id}`);
    expect(await status(fan, learn(id))).toBe(200);
    await h.db.entitlements.updateMany({
      where: { source_id: order_id },
      data: { revoked_at: new Date(), revoke_reason: 'refund' },
    });
    expect(await status(fan, learn(id))).toBe(404);
    expect((await fan.request('POST', `/v1/media/${video.id}/link`)).statusCode).toBe(404);
  });

  it('kennt freie Preiswahl und verkauft nichts, was nicht erschienen ist', async () => {
    const c = await creator();
    const prices = [{ ...price(1000), model: 'pay_what_you_want', suggested_minor: 2000 }];
    const { id } = await course(c, { prices });
    const fan = await h.signIn(newEmail());
    const low = await buy(fan, c, { kind: 'course', id, amount_minor: 500 });
    expect(low.json().errors[0].field).toBe('amount_minor');
    const { order_id } = await pay(fan, c, { kind: 'course', id, amount_minor: 3000 });
    const order = await h.db.orders.findUniqueOrThrow({ where: { id: order_id } });
    expect(Number(order.total_minor)).toBe(3000);
    await c.send('PATCH', `/courses/${id}`, { status: 'draft' });
    const next = await h.signIn(newEmail());
    expect(code(await buy(next, c, { kind: 'course', id, amount_minor: 3000 }))).toEqual([
      409,
      'not_for_sale',
    ]);
  });

  it('gehört zu einer Stufe, solange die Mitgliedschaft läuft', async () => {
    const c = await creator();
    const { id, slug } = await course(c, { tier_ids: [c.tier.id], prices: [] });
    const email = newEmail();
    const fan = await h.signIn(email);
    expect(await get(fan, `/creators/${c.handle}/courses/${slug}`)).toMatchObject({
      owned: false,
      prices: [],
      tiers: [{ id: c.tier.id, name: 'Atelier' }],
    });
    expect(code(await buy(fan, c, { kind: 'course', id }))).toEqual([409, 'not_for_sale']);
    const access = await join(c, email);
    expect((await get(fan, '/library?kind=course')).items).toMatchObject([
      { kind: 'course', id, source: 'subscription', lessons: 3, lessons_done: 0 },
    ]);
    expect(await status(fan, learn(id))).toBe(200);
    // Anders als Gekauftes geht der Kurs mit dem Archivieren und mit der Mitgliedschaft.
    await c.send('PATCH', `/courses/${id}`, { status: 'archived' });
    expect(await status(fan, learn(id))).toBe(404);
    await c.send('PATCH', `/courses/${id}`, { status: 'published' });
    expect(await status(fan, learn(id))).toBe(200);
    await h.db.entitlements.update({
      where: { id: access.id },
      data: { revoked_at: new Date(), revoke_reason: 'ended' },
    });
    expect(await status(fan, learn(id))).toBe(404);
    expect((await get(fan, '/library')).items).toEqual([]);
  });

  it('steckt mit anderem in einem Bundle, auch zwei Kurse allein', async () => {
    const c = await creator();
    const [one, two] = [await course(c), await course(c)];
    const add = (body: object) =>
      c.client.request('POST', '/v1/bundles', {
        name: 'Beide Kurse',
        prices: [price(8000)],
        status: 'published',
        ...body,
      });
    expect((await add({ course_ids: [one.id] })).statusCode).toBe(422);
    const foreign = await course(await creator());
    expect((await add({ course_ids: [one.id, foreign.id] })).json().errors[0].field).toBe('course_ids');
    const bundle = (await add({ course_ids: [one.id, two.id] })).json();
    expect(bundle).toMatchObject({ complete: true, product_ids: [], course_ids: [one.id, two.id] });
    const fan = await h.signIn(newEmail());
    await pay(fan, c, { kind: 'course', id: one.id });
    const view = () => get(fan, `/creators/${c.handle}/bundles/${bundle.slug}`);
    expect(await view()).toMatchObject({
      owned: false,
      courses: [
        { id: one.id, owned: true },
        { id: two.id, owned: false },
      ],
    });
    await pay(fan, c, { kind: 'bundle', id: bundle.id });
    expect(await status(fan, learn(two.id))).toBe(200);
    expect(await view()).toMatchObject({ owned: true });
    expect(code(await buy(fan, c, { kind: 'bundle', id: bundle.id }))).toEqual([409, 'already_owned']);
    await c.send('PATCH', `/courses/${two.id}`, { status: 'draft' });
    expect((await get(c.client, '/bundles')).items).toMatchObject([{ complete: false }]);
  });

  it('lässt sich einem Mitglied schenken', async () => {
    const c = await creator();
    const { id } = await course(c);
    const email = newEmail();
    const fan = await h.signIn(email);
    const user = await h.db.users.findUniqueOrThrow({ where: { email } });
    await h.db.follows.create({ data: { creator_id: c.id, user_id: user.id, source: 'checkout' } });
    await c.send('POST', `/members/${user.id}/access`, { resource_type: 'course', resource_id: id });
    expect(await status(fan, learn(id))).toBe(200);
    expect((await get(fan, '/library')).items).toMatchObject([{ id, source: 'manual' }]);
  });
});

describe('Zeitplan (K-3)', () => {
  it('öffnet ein Modul einige Tage nach dem Beginn der Person', async () => {
    const c = await creator();
    const { id, test } = await course(c, {}, { release_days: 7 });
    await h.db.courses.update({ where: { id }, data: { published_at: new Date(Date.now() - 30 * DAY) } });
    const fan = await h.signIn(newEmail());
    const { order_id } = await pay(fan, c, { kind: 'course', id });
    const modules = async () => (await get(fan, learn(id))).modules;
    const [first, second] = await modules();
    expect(first).toMatchObject({ is_open: true, opens_at: null });
    expect(second.is_open).toBe(false);
    expect(Math.abs(new Date(second.opens_at).getTime() - Date.now() - 7 * DAY)).toBeLessThan(60_000);
    expect(await status(fan, learn(id, test))).toBe(404);
    await h.db.entitlements.updateMany({
      where: { source_id: order_id },
      data: { starts_at: new Date(Date.now() - 8 * DAY) },
    });
    expect((await modules())[1].is_open).toBe(true);
    expect(await status(fan, learn(id, test))).toBe(200);
  });

  it('zählt bei Mitgliedern erst ab dem Erscheinen des Kurses', async () => {
    const c = await creator();
    const { id } = await course(c, { tier_ids: [c.tier.id] }, { release_days: 7 });
    const email = newEmail();
    const fan = await h.signIn(email);
    await join(c, email, new Date(Date.now() - 100 * DAY));
    expect((await get(fan, learn(id))).modules[1].is_open).toBe(false);
  });

  it('öffnet ein Modul an einem festen Tag für alle, für den Creator schon vorher', async () => {
    const c = await creator();
    const release_at = new Date(Date.now() + DAY).toISOString();
    const { id, test, view } = await course(c, {}, { release_at });
    const fan = await h.signIn(newEmail());
    await pay(fan, c, { kind: 'course', id });
    expect((await get(fan, learn(id))).modules[1]).toMatchObject({ is_open: false, opens_at: release_at });
    expect(await status(c.client, learn(id, test))).toBe(200);
    await h.db.modules.update({
      where: { id: view.modules[1].id },
      data: { release_at: new Date(Date.now() - 1000) },
    });
    expect(await status(fan, learn(id, test))).toBe(200);
  });
});

describe('Fortschritt, Quiz und Zertifikat (K-2)', () => {
  async function started() {
    const c = await creator();
    const made = await course(c);
    const fan = await h.signIn(newEmail());
    await pay(fan, c, { kind: 'course', id: made.id });
    const progress = async (lesson: string, body: object = {}) =>
      (await fan.request('PUT', `/v1${learn(made.id, lesson)}/progress`, body)).json();
    const answer = (answers: number[][]) =>
      fan.request('POST', `/v1${learn(made.id, made.test)}/quiz`, { answers });
    return { c, ...made, fan, progress, answer };
  }

  it('setzt bei der letzten Lektion fort und zählt im Studio mit', async () => {
    const { c, id, fan, intro, watch, test, video, progress } = await started();
    expect(await get(fan, learn(id))).toMatchObject({ next_lesson_id: intro, completed_count: 0 });
    expect((await progress(watch)).next_lesson_id).toBe(watch);
    await fan.request('PUT', `/v1/library/progress/${video.id}`, { position_ms: 30_000 });
    expect(await get(fan, learn(id, watch))).toMatchObject({ position_ms: 30_000, completed: false });
    expect(await progress(watch, { completed: true })).toMatchObject({
      next_lesson_id: test,
      completed_count: 1,
    });
    expect((await get(fan, '/library?state=in_progress')).items).toMatchObject([
      { kind: 'course', id, lessons: 3, lessons_done: 1 },
    ]);
    expect(await progress(watch, { completed: false })).toMatchObject({ completed_count: 0 });
    // Der Creator sieht sich den eigenen Kurs an und zählt nicht mit.
    await c.client.request('PUT', `/v1${learn(id, intro)}/progress`, { completed: true });
    expect(await get(c.client, `/courses/${id}`)).toMatchObject({ participants: 1, completed: 0 });
  });

  it('wertet das Quiz aus, ohne die Lösung zu verraten', async () => {
    const { id, fan, test, progress, answer } = await started();
    const lesson = await fan.request('GET', `/v1${learn(id, test)}`);
    expect(lesson.json().quiz.questions[1]).toEqual({
      question: 'Was sind Grundfarben?',
      multiple: true,
      answers: ['Gelb', 'Grün', 'Rot'],
    });
    expect(lesson.body).not.toContain('correct');
    expect(await progress(test, { completed: true })).toMatchObject({ code: 'quiz_required' });
    expect(code(await answer([[0]]))).toEqual([409, 'quiz_changed']);
    expect((await answer([[1], [0]])).json()).toEqual({ correct: [false, false], score: 0, passed: false });
    expect((await get(fan, learn(id, test))).completed).toBe(false);
    expect((await answer([[0], [0, 2]])).json()).toEqual({ correct: [true, true], score: 100, passed: true });
    // Ein schlechterer Versuch danach nimmt nichts weg.
    await answer([[1], [0]]);
    expect(await get(fan, learn(id, test))).toMatchObject({
      completed: true,
      quiz_score: 100,
      quiz_attempts: 3,
    });
  });

  it('stellt nach der letzten Lektion ein Zertifikat aus', async () => {
    const { c, id, fan, intro, watch, progress, answer } = await started();
    const path = `/v1${learn(id)}/certificate`;
    const issue = (holder_name: string) => fan.request('POST', path, { holder_name });
    await progress(intro, { completed: true });
    await progress(watch, { completed: true });
    expect(code(await issue('Lea Sommer'))).toEqual([409, 'course_incomplete']);
    expect((await fan.request('GET', path)).statusCode).toBe(404);
    await answer([[0], [0, 2]]);
    expect(await get(fan, learn(id))).toMatchObject({ completed_count: 3, next_lesson_id: null });
    expect((await get(fan, '/library?state=in_progress')).items).toEqual([]);
    const made = await issue('Lea Sommer');
    expect(made.statusCode).toBe(201);
    // Der Name steht fest.
    expect((await issue('Jemand anderes')).json()).toEqual(made.json());
    const pdf = await fan.request('GET', path);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await get(c.client, `/courses/${id}`)).toMatchObject({ participants: 1, completed: 1 });
    // Das Papier bleibt, auch wenn der Zugang endet.
    await h.db.entitlements.updateMany({
      where: { resource_id: id },
      data: { revoked_at: new Date(), revoke_reason: 'manual' },
    });
    expect((await fan.request('GET', path)).statusCode).toBe(200);
  });

  it('gibt kein Zertifikat, wenn der Creator es ausgeschaltet hat', async () => {
    const { c, id, fan, intro, watch, progress, answer } = await started();
    await c.send('PATCH', `/courses/${id}`, { certificate: false });
    await progress(intro, { completed: true });
    await progress(watch, { completed: true });
    await answer([[0], [0, 2]]);
    const issued = await fan.request('POST', `/v1${learn(id)}/certificate`, { holder_name: 'Lea' });
    expect(code(issued)).toEqual([409, 'course_incomplete']);
  });
});
