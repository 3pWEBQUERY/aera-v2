import { HIGHLIGHTS_READY_KEY, type Word } from '@aera/core/highlights';
import { conversionKey } from '@aera/core/video';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creator as anyCreator } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
  await h.redis.set(HIGHLIGHTS_READY_KEY, '1', 'EX', 300);
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof anyCreator>>;
async function creator(plan_code: string | null = 'pro') {
  const c = await anyCreator(h);
  if (plan_code)
    await h.db.creator_plans.create({
      data: { creator_id: c.id, plan_code, status: 'active', stripe_subscription_id: `sub_${c.id}` },
    });
  return c;
}
let count = 0;
const video = (c: Creator, minutes: number, data: object = {}) =>
  h.db.media_assets.create({
    data: {
      ...{ creator_id: c.id, uploaded_by: c.user.id, kind: 'video', purpose: 'content', status: 'ready' },
      ...{ storage_key: `videos/${++count}/high.mp4`, file_name: 'gespraech.mp4', mime_type: 'video/mp4' },
      ...{ size_bytes: 1000, duration_ms: minutes * 60_000, ...data },
    },
  });
const find = (c: Creator, media_id: string) => c.request('POST', '/v1/creators/me/highlights', { media_id });
const overview = async (c: Creator) => (await c.request('GET', '/v1/creators/me/highlights')).json();

const words: Word[] = Array.from({ length: 120 }, (_, i) => ({
  from: i * 500,
  to: i * 500 + 400,
  text: i % 4 === 3 ? `w${i}.` : `w${i}`,
}));
/** Fertige Suche mit einem Clip von Sekunde 10 bis 20. */
async function found(c: Creator) {
  const media = await video(c, 1);
  const storage_key = `highlights/${++count}.mp4`;
  h.files.set(storage_key, Buffer.from('clip'));
  const run = await h.db.highlight_runs.create({
    data: {
      ...{ creator_id: c.id, media_id: media.id, source_ms: 60_000, status: 'ready' },
      words,
      highlight_clips: {
        create: {
          ...{ creator_id: c.id, position: 1, title: 'Erster', starts_at_ms: 10_000, ends_at_ms: 20_000 },
          ...{ status: 'ready', storage_key, words: words.slice(20, 40) },
        },
      },
    },
    include: { highlight_clips: true },
  });
  return { run, clip: run.highlight_clips[0]!, storage_key };
}

describe('Highlights', () => {
  it('sucht in einem eigenen Video und zeigt den Stand', async () => {
    const c = await creator();
    const media = await video(c, 40);
    await video(c, 0.5);
    await video(c, 5, { status: 'failed' });
    await video(c, 5, { copied_from: media.id });
    const sources = (await c.request('GET', '/v1/creators/me/highlight-sources')).json().items;
    expect(sources).toMatchObject([{ id: media.id, title: 'gespraech', duration_ms: 2_400_000 }]);

    const made = await find(c, media.id);
    expect(made.statusCode).toBe(201);
    const { id } = made.json();
    expect(made.json()).toMatchObject({ status: 'queued', progress: null, clip_count: 0 });
    expect(h.jobs).toContainEqual(['highlights', id]);
    expect((await find(c, media.id)).json().code).toBe('highlights_running');

    await h.db.highlight_runs.update({ where: { id }, data: { status: 'transcribing' } });
    const progress = { state: 'running', percent: 30, seconds_left: 90 };
    await h.redis.set(conversionKey(id), JSON.stringify(progress));
    expect(await overview(c)).toMatchObject({
      available: true,
      usage: { limit_minutes: 300, used_minutes: 40 },
      items: [{ id, status: 'transcribing', progress }],
    });
  });

  it('merkt sich eine Suche in einem Video, das noch umgewandelt wird', async () => {
    const c = await creator();
    const media = await video(c, 5, { status: 'processing' });
    const progress = { state: 'running', percent: 10, seconds_left: null };
    await h.redis.set(conversionKey(media.id), JSON.stringify(progress));
    const { id, ...run } = (await find(c, media.id)).json();
    expect(run).toMatchObject({ status: 'queued', converting: true, progress });
    expect(h.jobs).not.toContainEqual(['highlights', id]);
  });

  it('sperrt nach dem Tarifende auch direkte Links zu bisherigen Clips', async () => {
    const c = await creator('business');
    const { run, clip } = await found(c);
    expect((await overview(c)).usage.limit_minutes).toBe(1800);
    await h.db.creator_plans.updateMany({
      where: { creator_id: c.id },
      data: { status: 'canceled', ended_at: new Date() },
    });
    for (const path of ['highlights', 'highlight-sources', `highlights/${run.id}`]) {
      const response = await c.request('GET', '/v1/creators/me/' + path);
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe('plan_required');
    }
    expect((await c.request('POST', `/v1/creators/me/highlight-clips/${clip.id}/download`)).statusCode).toBe(
      403,
    );
    expect((await c.request('DELETE', `/v1/creators/me/highlight-clips/${clip.id}`)).statusCode).toBe(403);
    expect((await c.request('DELETE', `/v1/creators/me/highlights/${run.id}`)).statusCode).toBe(403);
  });

  it('hält sich an die Minuten des Tarifs', async () => {
    const free = await creator(null);
    expect((await find(free, (await video(free, 2)).id)).json().code).toBe('plan_required');

    const c = await creator();
    const run = (minutes: number, data: object = {}) =>
      video(c, minutes).then(({ id: media_id }) =>
        h.db.highlight_runs.create({
          data: { creator_id: c.id, media_id, source_ms: minutes * 60_000, status: 'ready', ...data },
        }),
      );
    // Gescheiterte und solche aus dem letzten Monat zählen nicht, gelöschte schon.
    await run(200, { status: 'failed' });
    await run(200, { created_at: new Date(Date.now() - 32 * 86_400_000) });
    const gone = await run(240);
    await c.request('DELETE', `/v1/creators/me/highlights/${gone.id}`);
    expect((await overview(c)).usage.used_minutes).toBe(240);
    expect((await find(c, (await video(c, 61)).id)).json().code).toBe('highlight_limit_reached');
    const last = (await find(c, (await video(c, 60)).id)).json();
    // Vor dem Beginn abgebrochen kostet nichts.
    await c.request('DELETE', `/v1/creators/me/highlights/${last.id}`);
    expect((await overview(c)).usage.used_minutes).toBe(240);
  });

  it('zählt die Minuten seit der letzten Abbuchung', async () => {
    const c = await creator();
    const day = (n: number) => new Date(Date.now() + n * 86_400_000);
    const run = async (minutes: number, created_at: Date) =>
      h.db.highlight_runs.create({
        data: {
          ...{ creator_id: c.id, media_id: (await video(c, minutes)).id, created_at },
          ...{ source_ms: minutes * 60_000, status: 'ready' },
        },
      });
    const plan = (data: object) => h.db.creator_plans.updateMany({ where: { creator_id: c.id }, data });
    await run(100, day(-20));
    await run(40, day(-3));
    const period = { current_period_start: day(-10), current_period_end: day(20) };
    await plan(period);
    const usage = async () => (await overview(c)).usage;
    const resets_at = period.current_period_end.toISOString();
    expect(await usage()).toEqual({ limit_minutes: 300, used_minutes: 40, resets_at, renewal: 'renews' });
    // Ein Wechsel mittendrin ändert die Grenze, nicht den Verbrauch.
    await plan({ plan_code: 'premium' });
    expect(await usage()).toMatchObject({ limit_minutes: 900, used_minutes: 40 });
    await plan({ cancel_at_period_end: true });
    expect(await usage()).toMatchObject({ used_minutes: 40, resets_at, renewal: 'ends' });
    // Ohne Zahlung gibt es keine neuen Minuten.
    await plan({ cancel_at_period_end: false, status: 'past_due' });
    expect(await usage()).toMatchObject({ used_minutes: 140, renewal: 'unpaid' });
  });

  it('sagt, wenn der Server noch nicht eingerichtet ist', async () => {
    const c = await creator();
    await h.redis.set(HIGHLIGHTS_READY_KEY, '1');
    expect((await overview(c)).available).toBe(false);
    await h.redis.expire(HIGHLIGHTS_READY_KEY, 0);
    expect((await overview(c)).available).toBe(false);
    expect((await find(c, (await video(c, 2)).id)).json().code).toBe('highlights_unavailable');
    await h.redis.set(HIGHLIGHTS_READY_KEY, '1', 'EX', 300);
  });

  it('schneidet eigene Highlights nur aus fertigen eigenen Videos und übernimmt die passenden Wörter', async () => {
    const c = await creator();
    const { run } = await found(c);
    const url = `/v1/creators/me/highlights/${run.id}/clips`;
    const input = { title: 'Mein Schnitt', starts_at_ms: 2000, ends_at_ms: 7000 };
    expect((await (await creator()).request('POST', url, input)).statusCode).toBe(404);
    expect((await c.request('POST', url, { ...input, ends_at_ms: 6000 })).statusCode).toBe(422);
    expect((await c.request('POST', url, { ...input, ends_at_ms: 61000 })).statusCode).toBe(422);
    const made = await c.request('POST', url, input);
    expect(made.statusCode).toBe(201);
    expect(made.json()).toMatchObject({ ...input, status: 'queued' });
    expect(made.json().captions[0].text).toBe('w4 w5 w6 w7.');
    expect(h.jobs).toContainEqual(['cut_1', made.json().id]);
    await c.request('DELETE', `/v1/creators/me/highlights/${run.id}`);
    expect((await c.request('POST', url, input)).statusCode).toBe(404);
  });

  it('ändert Texte sofort und schneidet nur neu, wenn sich das Bild ändert', async () => {
    const c = await creator();
    const { run, clip } = await found(c);
    const url = `/v1/creators/me/highlight-clips/${clip.id}`;
    const patch = async (body: object) => (await c.request('PATCH', url, body)).json();
    const detail = (await c.request('GET', `/v1/creators/me/highlights/${run.id}`)).json();
    const captions: string[] = detail.clips[0].captions.map((line: { text: string }) => line.text);
    expect(captions).toEqual(['w20 w21 w22 w23.', 'w24 w25 w26 w27.', 'w28 w29 w30 w31.', 'w32 w33 w34 w35.', 'w36 w37 w38 w39.']); // prettier-ignore

    h.jobs.length = 0;
    expect(await patch({ title: 'Neu', post_text: 'Text', framing: 'follow', captions })).toMatchObject({
      ...{ title: 'Neu', post_text: 'Text', status: 'ready', revision: 1 },
      url: expect.stringContaining('https://'),
    });
    expect(h.jobs).toEqual([]);

    captions[0] = 'Hallo zusammen';
    const moved = await patch({ captions, starts_at_ms: 8000, framing: 'fit' });
    expect(moved).toMatchObject({ status: 'queued', revision: 2, url: null, framing: 'fit' });
    expect(moved.captions.map((line: { text: string }) => line.text).slice(0, 2)).toEqual([
      'w16 w17 w18 w19.',
      'Hallo zusammen w24 w25',
    ]);
    expect(h.jobs).toEqual([['cut_2', clip.id]]);

    const problem = async (body: object) => {
      const { errors } = await patch(body);
      return errors[0].code;
    };
    expect(await problem({ captions: ['zu wenig'] })).toBe('line_count');
    expect(await problem({ ends_at_ms: 9000 })).toBe('invalid_length');
    expect(await problem({ starts_at_ms: 50_000, ends_at_ms: 61_000 })).toBe('too_late');
    // Ein gescheiterter Clip bekommt auch ohne Änderung einen neuen Versuch.
    await h.db.highlight_clips.update({ where: { id: clip.id }, data: { status: 'failed' } });
    expect(await patch({})).toMatchObject({ status: 'queued', revision: 3 });
    expect((await c.request('POST', `${url}/download`)).json().code).toBe('clip_not_ready');
  });

  it('gibt Clips zum Speichern heraus und löscht ihre Dateien', async () => {
    const c = await creator();
    const [one, two] = [await found(c), await found(c)];
    const url = `/v1/creators/me/highlight-clips/${one.clip.id}`;
    expect((await c.request('POST', `${url}/download`)).json().url).toContain('Erster.mp4');
    expect((await c.request('DELETE', url)).statusCode).toBe(204);
    expect(h.files.has(one.storage_key)).toBe(false);
    expect((await c.request('DELETE', `/v1/creators/me/highlights/${two.run.id}`)).statusCode).toBe(204);
    expect(h.files.has(two.storage_key)).toBe(false);
    const row = await h.db.highlight_runs.findUniqueOrThrow({ where: { id: two.run.id } });
    expect(row).toMatchObject({ words: [], deleted_at: expect.any(Date) });
    expect((await overview(c)).items.map((run: { id: string }) => run.id)).toEqual([one.run.id]);
    expect((await c.request('GET', `/v1/creators/me/highlights/${two.run.id}`)).statusCode).toBe(404);
  });
});
