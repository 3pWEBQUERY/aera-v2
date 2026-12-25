import { randomUUID } from 'node:crypto';
import { conversionKey, videoKeys } from '@aera/core/video';
import { deliverPrepared } from '@aera/db/inbox';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
let make: ReturnType<typeof fixtures>;
type Creator = Awaited<ReturnType<ReturnType<typeof fixtures>['creator']>>;
beforeAll(async () => {
  h = await createHarness();
  make = fixtures(h);
});
afterAll(() => h?.close());

const MINUTE = 60_000;
/** Creator mit Startseite, denn Beiträge erscheinen dort. */
async function creator() {
  const c = await make.creator();
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  return c;
}
const upload = { kind: 'video', purpose: 'content', file_name: 'film.mov', mime_type: 'video/quicktime' };

/** Fertig umgewandeltes Video, wie es der Worker hinterlässt. */
async function video(c: Creator, minutes: number, status = 'ready') {
  const id = randomUUID();
  const keys = videoKeys(id);
  h.files.set(
    keys.master,
    Buffer.from('#EXTM3U\n#EXT-X-STREAM-INF:A\nhigh.m3u8\n\n#EXT-X-STREAM-INF:B\nlow.m3u8\n'),
  );
  h.files.set(
    keys.playlist('high'),
    Buffer.from(
      '#EXTM3U\n#EXT-X-MAP:URI="high.mp4",BYTERANGE="9@0"\n#EXTINF:6,\n#EXT-X-BYTERANGE:5@9\nhigh.mp4\n',
    ),
  );
  await h.db.media_assets.create({
    data: {
      ...upload,
      id,
      creator_id: c.id,
      uploaded_by: c.user.id,
      status,
      storage_key: keys.file('high'),
      size_bytes: 5,
      duration_ms: minutes * MINUTE,
    },
  });
  return id;
}
async function post(c: Creator, media_id: string, access: object[], is_locked = true) {
  const draft = await c.request('POST', '/v1/posts', {
    type: 'video',
    title: `Film ${randomUUID()}`,
    media: [{ media_id, is_locked }],
    access,
  });
  expect(draft.statusCode).toBe(201);
  const done = await c.request('POST', `/v1/posts/${draft.json().id}/publish`, {});
  expect(done.statusCode).toBe(200);
  return done.json();
}
const link = (client: Pick<Creator, 'request'>, id: string) => client.request('POST', `/v1/media/${id}/link`);
const path = (url: string) => new URL(url).pathname + new URL(url).search;

it('nimmt ein Video an, bis der Speicher voll ist', async () => {
  const c = await creator();
  const start = (more = {}) => c.request('POST', '/v1/media', { ...upload, size_bytes: 3, ...more });
  const { media_id } = (await start({ duration_ms: 5 * MINUTE })).json();
  const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
  h.files.set(storage_key!, Buffer.from('abc'));
  const done = await c.request('POST', `/v1/media/${media_id}/complete`);
  expect(done.json()).toMatchObject({ status: 'processing', duration_ms: 5 * MINUTE });
  const state = async () => (await c.request('GET', `/v1/media/${media_id}`)).json().conversion;
  expect(await state()).toEqual({ state: 'waiting', percent: 0, seconds_left: null });
  const running = { state: 'running', percent: 40, seconds_left: 95 };
  await h.redis.set(conversionKey(media_id), JSON.stringify(running));
  expect(await state()).toEqual(running);
  expect(h.jobs.at(-1)).toEqual(['video', media_id]);
  expect((await start({ mime_type: 'video/x-flv' })).json().errors[0].field).toBe('mime_type');
  expect((await start({ purpose: 'product' })).json().errors[0].field).toBe('purpose');
  expect((await start({ purpose: 'message' })).statusCode).toBe(201);

  await video(c, 290);
  expect((await start({ duration_ms: 5 * MINUTE })).statusCode).toBe(201);
  expect(code(await start({ duration_ms: 6 * MINUTE }))).toEqual([403, 'plan_limit_reached']);
  // Was nur noch in gelöschten Beiträgen steckt, braucht keinen Platz mehr.
  const live = await post(c, await video(c, 5), [{ kind: 'public' }], false);
  expect(code(await start())).toEqual([403, 'plan_limit_reached']);
  expect(await c.get('/creators/me/video-usage')).toMatchObject({
    plan: 'standard',
    stored_minutes: 300,
    storage_limit_minutes: 300,
  });
  await c.request('DELETE', `/v1/posts/${live.id}`);
  expect((await start()).statusCode).toBe(201);
});

it('zeigt ein gesperrtes Video nur mit Zugang und nur mit gültigem Token', async () => {
  const c = await creator();
  const id = await video(c, 10);
  await post(c, id, [{ kind: 'follower' }]);
  const visitor = h.browser();
  const list = (await visitor.request('GET', `/v1/creators/${await handle(c)}/posts`)).json();
  expect(list.items[0]).toMatchObject({
    media: [],
    locked: { duration_ms: 10 * MINUTE, blurred_images: [], cover_media_id: id },
  });
  expect((await link(visitor, id)).statusCode).toBe(404);
  const fan = await h.signIn('zuschauer@example.com');
  await fan.request('POST', `/v1/creators/${await handle(c)}/follow`, { email_opt_in: false });
  const { url, playback_token } = (await link(fan, id)).json();

  // Der Player schickt keine Cookies mit; das Token genügt.
  const master = await visitor.request('GET', path(url));
  expect(master.headers['cache-control']).toBe('private, no-store');
  expect(master.body).toContain(`\nhigh.m3u8?token=${playback_token}\n`);
  expect(master.body).toContain(`\nlow.m3u8?token=${playback_token}\n`);
  const stream = (name: string, token: string, media = id) =>
    visitor.request('GET', `/v1/media/${media}/stream/${name}.m3u8?token=${token}`);
  const high = await stream('high', playback_token);
  const file = `https://bucket.example/${videoKeys(id).file('high')}`;
  expect(high.body).toContain(`URI="${file}"`);
  expect(high.body).toContain(`\n${file}\n`);

  const [text, signature] = playback_token.split('.');
  const longer = JSON.parse(Buffer.from(text, 'base64url').toString());
  const forged = Buffer.from(JSON.stringify({ ...longer, until: longer.until * 2 })).toString('base64url');
  for (const token of ['', 'x', text, `${forged}.${signature}`])
    expect((await stream('high', token)).statusCode).toBe(404);
  expect((await stream('high', playback_token, await video(c, 1))).statusCode).toBe(404);
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 46 * MINUTE });
  expect((await stream('high', playback_token)).statusCode).toBe(404);
  vi.useRealTimers();
  await h.db.media_assets.update({ where: { id }, data: { status: 'blocked' } });
  expect((await stream('high', playback_token)).statusCode).toBe(404);
});
const handle = async (c: Creator) => (await h.db.creators.findUniqueOrThrow({ where: { id: c.id } })).handle;

it('zählt kostenloses Abspielen und pausiert es an der Grenze, nie für zahlende Fans', async () => {
  const c = await creator();
  // Bei ungerader Dauer ergibt die Wiedergabefrist (1,5 × Dauer) eine halbe Millisekunde.
  const id = await video(c, (10 * MINUTE + 1) / MINUTE);
  await post(c, id, [{ kind: 'public' }], false);
  const visitor = h.browser();
  const fan = await h.signIn('mitglied@example.com');
  await h.db.entitlements.create({
    data: {
      user_id: fan.user.id,
      creator_id: c.id,
      resource_type: 'tier',
      resource_id: (await c.tier('Fan', 1)).id,
      source_type: 'manual',
    },
  });
  const watch = async (client: Pick<Creator, 'request'>, seconds: number) => {
    const { playback_token } = (await link(client, id)).json();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    const response = await client.request('POST', `/v1/media/${id}/playback`, { playback_token, seconds });
    // Gleich nochmals: In null Sekunden lässt sich nichts abspielen.
    await client.request('POST', `/v1/media/${id}/playback`, { playback_token, seconds });
    vi.useRealTimers();
    expect(response.statusCode).toBe(204);
  };
  await watch(visitor, 60);
  await watch(visitor, 60);
  await watch(fan, 120);
  await watch(c, 60);
  const usage = await c.get('/creators/me/video-usage');
  expect(usage).toMatchObject({
    free_minutes_this_month: 2,
    paid_minutes_this_month: 2,
    free_limit_minutes: 5000,
  });
  expect(new Date(usage.resets_at).getTime()).toBeGreaterThan(Date.now());

  await h.db.video_usage_monthly.updateMany({
    where: { creator_id: c.id },
    data: { free_seconds: 5000 * 60 },
  });
  expect(code(await link(visitor, id))).toEqual([403, 'plan_limit_reached']);
  expect((await link(fan, id)).statusCode).toBe(200);
  expect((await link(c, id)).statusCode).toBe(200);
});

it('veröffentlicht erst, wenn das Video umgewandelt ist', async () => {
  const c = await creator();
  const id = await video(c, 1, 'processing');
  const waiting = await post(c, id, [{ kind: 'public' }], false);
  expect(waiting).toMatchObject({ status: 'scheduled', media: [{ media: { status: 'processing' } }] });
  await h.db.media_assets.update({ where: { id }, data: { status: 'failed' } });
  const again = await c.request('POST', `/v1/posts/${waiting.id}/publish`, {});
  expect(again.json().errors).toMatchObject([{ field: 'media', code: 'failed' }]);

  // In einem erschienenen Beitrag fehlt das neue Video, bis es bereit ist.
  const live = await post(c, await video(c, 1), [{ kind: 'public' }], false);
  const next = await video(c, 1, 'processing');
  const media = [{ media_id: next, is_locked: false }];
  expect((await c.request('PATCH', `/v1/posts/${live.id}`, { media })).statusCode).toBe(200);
  const shown = async () =>
    (await h.browser().request('GET', `/v1/creators/${await handle(c)}/posts`)).json().items[0].media;
  expect(await shown()).toEqual([]);
  await h.db.media_assets.update({ where: { id: next }, data: { status: 'ready' } });
  expect(await shown()).toMatchObject([{ id: next, kind: 'video' }]);
});

it('spielt Videos im Gespräch, gegen Bezahlung erst nach dem Kauf', async () => {
  const c = await creator();
  const fan = await h.signIn('post@example.com');
  const talk = await h.db.conversations.create({
    data: { creator_id: c.id, user_id: fan.user.id, last_message_at: new Date() },
  });
  const path = `/v1/conversations/${talk.id}/messages`;
  await h.db.inbox_settings.create({ data: { creator_id: c.id, who_can_write: 'everyone' } });
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
  const start = (more = {}) =>
    fan.request('POST', '/v1/media', {
      ...upload,
      purpose: 'message',
      conversation_id: talk.id,
      size_bytes: 3,
      ...more,
    });
  expect(code(await start())).toEqual([403, 'attachments_not_allowed']);

  const [free, sold] = [await video(c, 1), await video(c, 2)];
  await h.db.media_assets.updateMany({ where: { id: { in: [free, sold] } }, data: { purpose: 'message' } });
  expect((await c.request('POST', path, { media_ids: [free] })).statusCode).toBe(201);
  const message = (await c.request('POST', path, { media_ids: [sold] })).json();
  const { id: lock } = await h.db.message_unlocks.create({
    data: { creator_id: c.id, message_id: message.id, amount_minor: 500, currency: 'CHF' },
  });
  expect((await link(fan, free)).statusCode).toBe(200);
  expect((await link(fan, sold)).statusCode).toBe(404);
  const [seen] = (await fan.request('GET', path)).json().items;
  expect(seen.attachments).toMatchObject([
    { kind: 'video', locked: true, media: null, blurred: { media_id: sold } },
  ]);
  await h.db.entitlements.create({
    data: {
      user_id: fan.user.id,
      creator_id: c.id,
      resource_type: 'message_unlock',
      resource_id: lock,
      source_type: 'manual',
      starts_at: new Date(),
    },
  });
  expect((await link(fan, sold)).statusCode).toBe(200);

  // Der Fan schickt selbst eines. Es zählt gegen keine Grenze des Creators.
  expect(code(await start({ duration_ms: 4 * MINUTE }))).toEqual([422, 'video_too_long']);
  const { media_id } = (await start({ duration_ms: 2 * MINUTE })).json();
  const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
  h.files.set(storage_key!, Buffer.from('abc'));
  await fan.request('POST', `/v1/media/${media_id}/complete`);
  expect(h.jobs.at(-1)).toEqual(['video', media_id]);
  const deliver = () =>
    deliverPrepared(h.db, (err) => {
      throw err;
    });
  // Umgewandelt ist es noch nicht: Bis dahin sieht die Nachricht nur, wer sie schreibt.
  const post = async () => (await fan.request('POST', path, { media_ids: [media_id] })).json();
  const waiting = await post();
  expect(waiting.status).toBe('preparing');
  const states = async (from: Pick<Creator, 'request'>) =>
    (await from.request('GET', path)).json().items.map((m: { status: string }) => m.status);
  expect(await states(fan)).toEqual(['preparing', 'sent', 'sent']);
  expect(await states(c)).toEqual(['sent', 'sent']);
  expect((await link(c, media_id)).statusCode).toBe(404);
  expect(await deliver()).toEqual([]);
  const drop = (from: Pick<Creator, 'request'>, id: string) => from.request('DELETE', `${path}/${id}`);
  expect((await drop(c, waiting.id)).statusCode).toBe(404);
  expect((await drop(fan, waiting.id)).statusCode).toBe(204);
  expect(await states(fan)).toEqual(['sent', 'sent']);

  const again = await post();
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'failed' } });
  expect(await states(fan)).toEqual(['failed', 'sent', 'sent']);
  expect(code(await fan.request('POST', path, { media_ids: [media_id] }))).toEqual([422, 'video_unreadable']);
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'blocked' } });
  expect(await states(fan)).toEqual(['failed', 'sent', 'sent']);
  expect(code(await fan.request('POST', path, { media_ids: [media_id] }))).toEqual([422, 'file_blocked']);
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
  expect(await deliver()).toMatchObject([{ message_id: again.id, from_creator: false }]);
  expect(await deliver()).toEqual([]);
  expect(await states(c)).toEqual(['sent', 'sent', 'sent']);
  expect(code(await drop(fan, again.id))).toEqual([409, 'message_sent']);
  expect((await link(c, media_id)).statusCode).toBe(200);
  expect(await c.get('/creators/me/video-usage')).toMatchObject({ stored_minutes: 3 });

  // Nach einer Sperre geht nichts mehr raus.
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'processing' } });
  await post();
  await h.db.conversations.update({ where: { id: talk.id }, data: { blocked_at: new Date() } });
  await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
  await deliver();
  expect(await states(fan)).toEqual(['sent', 'sent', 'sent']);
});

it('nimmt Kapitel und Untertitel an und zeigt sie nur mit Zugang', async () => {
  const c = await creator();
  const id = await video(c, 10);
  await post(c, id, [{ kind: 'follower' }]);
  const chapters = [
    { starts_at_ms: 0, title: 'Anfang' },
    { starts_at_ms: 60_000, title: 'Skizze' },
  ];
  const change = (body: object) => c.request('PATCH', `/v1/media/${id}`, body);
  expect((await change({ chapters })).json()).toMatchObject({ chapters });
  expect((await change({ chapters: [...chapters].reverse() })).statusCode).toBe(422);
  const add = (language: string, label: string) =>
    c.request('POST', `/v1/media/${id}/captions`, { language, label, size_bytes: 20 });
  expect((await add('de', 'Deutsch')).json()).toMatchObject({ headers: { 'content-type': 'text/vtt' } });
  const [first] = await h.db.media_captions.findMany({ where: { media_id: id } });
  h.files.set(first!.storage_key, Buffer.from('alt'));
  // Dieselbe Sprache nochmals ersetzt die Datei.
  await add('de', 'Deutsch, neu');
  expect(h.files.has(first!.storage_key)).toBe(false);
  const [caption] = (await c.request('GET', `/v1/media/${id}`)).json().captions;
  expect(caption).toMatchObject({ language: 'de', label: 'Deutsch, neu' });
  const row = await h.db.media_captions.findUniqueOrThrow({ where: { id: caption.id } });
  h.files.set(row.storage_key, Buffer.from('WEBVTT\n\nHallo'));

  const visitor = h.browser();
  const posts = `/v1/creators/${await handle(c)}/posts`;
  expect((await visitor.request('GET', posts)).body).not.toMatch(/Skizze|Deutsch/);
  const { playback_token } = (await link(c, id)).json();
  const read = (token: string) =>
    visitor.request('GET', `/v1/media/${id}/captions/${caption.id}?token=${token}`);
  expect((await read(playback_token)).body).toBe('WEBVTT\n\nHallo');
  expect((await read('x')).statusCode).toBe(404);
  const stranger = await creator();
  const remove = (client: Pick<Creator, 'request'>) =>
    client.request('DELETE', `/v1/media/${id}/captions/${caption.id}`);
  expect((await remove(stranger)).statusCode).toBe(404);
  expect((await remove(c)).statusCode).toBe(204);
  expect(h.files.has(row.storage_key)).toBe(false);
});

it('zeigt den freien Ausschnitt eines gesperrten Videos, aber nicht bei «Nur Titel»', async () => {
  const c = await creator();
  const id = await video(c, 10);
  const live = await post(c, id, [{ kind: 'follower' }]);
  await c.request('PATCH', `/v1/media/${id}`, { preview_seconds: 30 });
  expect(h.jobs.at(-1)).toEqual(['clip', id]);
  const count = h.jobs.length;
  await c.request('PATCH', `/v1/media/${id}`, { preview_seconds: 30 });
  expect(h.jobs).toHaveLength(count);
  const visitor = h.browser();
  const clip = async () => {
    const list = await visitor.request('GET', `/v1/creators/${await handle(c)}/posts`);
    return list.json().items[0].locked.preview_clip_url;
  };
  const open = () => visitor.request('GET', `/v1/media/${id}/preview`);
  expect([await clip(), (await open()).statusCode]).toEqual([null, 404]);
  const storage_key = `videos/${id}/clip-30.mp4`;
  h.files.set(storage_key, Buffer.from('x'));
  await h.db.media_variants.create({
    data: { media_id: id, kind: 'preview_clip', storage_key, mime_type: 'video/mp4' },
  });
  expect(await clip()).toContain(`/v1/media/${id}/preview`);
  const answer = await open();
  expect([answer.statusCode, answer.headers.location]).toEqual([
    302,
    `https://bucket.example/${storage_key}`,
  ]);
  await c.request('PATCH', `/v1/posts/${live.id}`, { locked_visibility: 'title_only' });
  expect([await clip(), (await open()).statusCode]).toEqual([null, 404]);
  await c.request('PATCH', `/v1/media/${id}`, { preview_seconds: null });
  expect(h.files.has(storage_key)).toBe(false);
});

it('weist den Creator bei 80 und bei 100 % je einmal hin', async () => {
  const c = await creator();
  const id = await video(c, 10);
  await post(c, id, [{ kind: 'public' }], false);
  const visitor = h.browser();
  const watch = async (before: number) => {
    const { playback_token } = (await link(visitor, id)).json();
    const month = new Date(new Date().toISOString().slice(0, 8) + '01');
    const free_seconds = before * 60 - 60;
    await h.db.video_usage_monthly.upsert({
      where: { creator_id_month: { creator_id: c.id, month } },
      create: { creator_id: c.id, month, free_seconds },
      update: { free_seconds },
    });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    await visitor.request('POST', `/v1/media/${id}/playback`, { playback_token, seconds: 60 });
    vi.useRealTimers();
  };
  const sent = () => h.jobs.filter(([name, to]) => name.startsWith('limit') && to === c.id).map(([n]) => n);
  await watch(3999);
  expect(sent()).toEqual([]);
  await watch(4000);
  await watch(4100);
  expect(sent()).toEqual(['limit_80']);
  await watch(5000);
  expect(sent()).toEqual(['limit_80', 'limit_100']);
});
