import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AI_DEFAULT_MODEL } from '@aera/core/ai';
import type { Word } from '@aera/core/highlights';
import { createMemoryStorage } from '@aera/core/testing';
import { videoKeys, type Conversion } from '@aera/core/video';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { DelayedError } from 'bullmq';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { clipOverlay } from '../src/captions';
import {
  createChoose,
  sentences,
  toPassages,
  transcript,
  type ChoiceUsage,
  type Passage,
} from '../src/highlight-choice';
import {
  cutClip,
  findHighlights,
  framingFilter,
  giveUpClip,
  giveUpHighlights,
  neededParts,
  releaseHighlights,
  searchOriginal,
  type HighlightTools,
} from '../src/highlights';
import { createTranscribe } from '../src/speech';
import { unlessStopped } from '../src/unless-stopped';
import { processVideo } from '../src/video';
import { quietCut, SAMPLE_RATE, toWords, WINDOW } from '../src/windows';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let uploaded_by: string;
let media_id: string;
const folder = mkdtempSync(join(tmpdir(), 'aera-highlights-probe-'));
// video.test.ts läuft gleichzeitig und prüft, dass im gemeinsamen Ordner nichts liegen bleibt.
process.env.TMPDIR = folder;
const { files, storage } = createMemoryStorage();
const cuts: [string, number][] = [];

/** 75 Sekunden: links rot, in der Mitte grün, rechts blau. Der Ton ist je Hälfte ein anderer. */
function film(name: string, sound = true) {
  const file = join(folder, name);
  const bars = ['red', 'green', 'blue'].map((c) => ['-f', 'lavfi', '-i', `color=${c}:s=240x360:r=10:d=75`]);
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', ...bars.flat()],
    ...(sound ? ['-f', 'lavfi', '-i', 'sine=440:d=75', '-map', '3:a', '-c:a', 'aac'] : []),
    ...['-filter_complex', '[0][1][2]hstack=3[v]', '-map', '[v]'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file],
  ]);
  return readFileSync(file);
}
async function upload(body: Buffer) {
  const storage_key = `uploads/${Math.random()}`;
  files.set(storage_key, body);
  const { id } = await db.media_assets.create({
    data: {
      ...{ creator_id, uploaded_by, storage_key, kind: 'video', purpose: 'content', status: 'processing' },
      ...{ file_name: 'film.mp4', mime_type: 'video/mp4', size_bytes: body.length },
    },
  });
  return id;
}
async function convert(body: Buffer) {
  const id = await upload(body);
  const checks = {
    scanners: {},
    sendModeration: async () => {},
    sendAlarm: async () => {},
    report: () => {},
  };
  expect(await processVideo({ ...checks, db, storage, threads: 2 }, { id })).toBe('ready');
  return id;
}

/** Ein Wort je 500 ms, jedes zehnte beendet einen Satz. */
const spoken: Word[] = Array.from({ length: 140 }, (_, i) => ({
  from: i * 500,
  to: i * 500 + 400,
  text: i % 10 === 9 ? `w${i}.` : `w${i}`,
}));
const passage: Passage = {
  ...{ title: 'Der beste Moment', reason: 'Überrascht', post_text: 'Schau rein. #film' },
  ...{ starts_at_ms: 20_000, ends_at_ms: 28_000 },
};
const heard = new Map<string, { done_ms: number; words: Word[] }>();
const soundMs = (sound: string) => statSync(sound).size / 2 / 16;
const tools = (more: Partial<HighlightTools> = {}): HighlightTools => ({
  ...{ db, storage, threads: 2, webOrigin: 'https://aera.example' },
  transcribe: async (sound, _tools, onPart) => onPart(soundMs(sound), spoken),
  heard: {
    load: async (id) => heard.get(id) ?? null,
    save: async (id, now) => heard.set(id, now),
    clear: async (id) => heard.delete(id),
  },
  choose: async () => [passage],
  cutClip: async ({ id }, revision) => cuts.push([id, revision]),
  ...more,
});
const startRun = (media = media_id) =>
  db.highlight_runs.create({
    data: { creator_id, media_id: media, created_by: uploaded_by, source_ms: 75_000 },
  });
const run = (id: string) =>
  db.highlight_runs.findUniqueOrThrow({ where: { id }, include: { highlight_clips: true } });

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: uploaded_by } = await db.users.create({ data: { email: 'clip@example.com' } }));
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: uploaded_by, handle: 'mira', name: 'Mira' },
  }));
  media_id = await convert(film('film.mp4'));
}, 90_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});
beforeEach(() => void cuts.splice(0));

/** Mittlere Farbe eines Ausschnitts in einem fertigen Clip. */
async function color(
  key: string,
  at: number,
  area: { left: number; top: number; width: number; height: number },
) {
  const file = join(folder, 'fertig.mp4');
  writeFileSync(file, files.get(key)!);
  const png = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
    { maxBuffer: 1e8 },
  );
  const { channels } = await sharp(await sharp(png).extract(area).png().toBuffer()).stats();
  return channels.slice(0, 3).map((c) => ({ mean: Math.round(c.mean), max: c.max }));
}
const probe = (key: string) => {
  const file = join(folder, 'fertig.mp4');
  writeFileSync(file, files.get(key)!);
  const show = ['-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', file];
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...show]).toString());
};

it('findet Stellen und schneidet daraus einen Clip im Hochformat', async () => {
  const { id } = await startRun();
  const seen: Conversion[] = [];
  const showProgress = async (_: string, conversion: Conversion) => seen.push(conversion);
  expect(await findHighlights(tools({ showProgress }), { id })).toBe('ready');
  expect(seen[0]).toMatchObject({ state: 'running', percent: 0 });
  const {
    status,
    finished_at,
    highlight_clips: [clip],
  } = await run(id);
  expect({ status, clip }).toMatchObject({
    status: 'ready',
    clip: { ...passage, position: 1, status: 'queued', framing: 'follow', focus: 50 },
  });
  expect(finished_at).not.toBeNull();
  expect((clip!.words as unknown as Word[]).map((word) => word.text)).toEqual(
    spoken.slice(40, 56).map((word) => word.text),
  );
  expect(cuts).toEqual([[clip!.id, 1]]);

  expect(await cutClip(tools(), { id: clip!.id })).toBe('ready');
  const done = await db.highlight_clips.findUniqueOrThrow({ where: { id: clip!.id } });
  expect(done.storage_key).toBe(`highlights/${clip!.id}/1.mp4`);
  const { streams, format } = probe(done.storage_key!);
  expect(streams[0]).toMatchObject({ codec_name: 'h264', width: 1080, height: 1920 });
  expect(streams[1].codec_name).toBe('aac');
  expect(Number(format.duration)).toBeCloseTo(8, 0);
  // Die Mitte des Bildes ist grün, die Untertitel sind weiss und gelb, oben steht die Adresse.
  const middle = await color(done.storage_key!, 4, { left: 400, top: 800, width: 100, height: 100 });
  expect(middle[0]!.mean).toBeLessThan(30);
  expect(middle[1]!.mean).toBeGreaterThan(90);
  const text = await color(done.storage_key!, 4, { left: 0, top: 1300, width: 1080, height: 110 });
  expect(text[0]!.max).toBeGreaterThan(200);
  const link = await color(done.storage_key!, 4, { left: 0, top: 185, width: 1080, height: 60 });
  expect(link[0]!.max).toBeGreaterThan(200);
  // Der Auftrag ein zweites Mal ändert nichts.
  expect(await cutClip(tools(), { id: clip!.id })).toBe('obsolete');
  expect(await findHighlights(tools(), { id })).toBe('ready');
  expect(cuts).toHaveLength(1);
}, 60_000);

it('sucht und schneidet schon im Original, bevor es umgewandelt ist', async () => {
  const body = readFileSync(join(folder, 'film.mp4'));
  const media = await upload(body);
  const { id } = await startRun(media);
  const original = { file: join(folder, 'film.mp4'), duration_ms: 75_000 };
  const errors: unknown[] = [];
  const search = (more?: Partial<HighlightTools>) =>
    searchOriginal(tools(more), media, original, (err) => errors.push(err));

  // Was scheitert, hält das Umwandeln nicht auf und wartet auf den nächsten Versuch.
  await search({ choose: async () => Promise.reject(new Error('überlastet')) });
  expect(errors).toHaveLength(1);
  expect((await run(id)).status).toBe('queued');
  const stop = new AbortController();
  const stopped = async () => {
    stop.abort();
    throw new Error('beendet');
  };
  await expect(search({ choose: stopped, signal: stop.signal })).rejects.toThrow('beendet');

  await search();
  const {
    status,
    highlight_clips: [clip],
  } = await run(id);
  expect(status).toBe('ready');
  expect(cuts).toEqual([[clip!.id, 1]]);
  expect(readFileSync(original.file).equals(body)).toBe(true);
  expect(await cutClip(tools(), { id: clip!.id })).toBe('ready');
  const { streams, format } = probe(`highlights/${clip!.id}/1.mp4`);
  expect(streams[0]).toMatchObject({ codec_name: 'h264', width: 1080, height: 1920 });
  expect(streams[1].codec_name).toBe('aac');
  expect(Number(format.duration)).toBeCloseTo(8, 0);
  // Danach ist nichts mehr zu tun.
  await search();
  expect(cuts).toHaveLength(1);
}, 60_000);

it('schneidet nach einer Änderung neu und räumt die alte Fassung weg', async () => {
  const clip = await db.highlight_clips.findFirstOrThrow({ where: { highlight_runs: { media_id } } });
  const old = clip.storage_key!;
  await db.highlight_clips.update({
    where: { id: clip.id },
    data: { status: 'queued', revision: 2, focus: 0, show_captions: false, show_link: false },
  });
  expect(await cutClip(tools(), { id: clip.id })).toBe('ready');
  const key = `highlights/${clip.id}/2.mp4`;
  expect(files.has(old)).toBe(false);
  // Ganz links ist das Bild rot, und nichts steht mehr darauf.
  const [red, green] = await color(key, 4, { left: 100, top: 1200, width: 300, height: 300 });
  expect(red!.mean).toBeGreaterThan(200);
  expect(green!.max).toBeLessThan(60);

  // Das ganze Bild steht in der Mitte vor einem unscharfen Hintergrund.
  await db.highlight_clips.update({
    where: { id: clip.id },
    data: { status: 'queued', revision: 3, framing: 'fit' },
  });
  expect(await cutClip(tools(), { id: clip.id })).toBe('ready');
  const side = { top: 900, width: 60, height: 60 };
  const fit = `highlights/${clip.id}/3.mp4`;
  expect((await color(fit, 4, { left: 20, ...side }))[0]!.mean).toBeGreaterThan(200);
  expect((await color(fit, 4, { left: 1000, ...side }))[2]!.mean).toBeGreaterThan(200);
}, 60_000);

it('verwirft, was inzwischen geändert oder gelöscht ist', async () => {
  const clip = await db.highlight_clips.findFirstOrThrow({ where: { highlight_runs: { media_id } } });
  await db.highlight_clips.update({ where: { id: clip.id }, data: { status: 'queued', revision: 4 } });
  const late = {
    ...storage,
    putStream: async (...args: Parameters<typeof storage.putStream>) => {
      await storage.putStream(...args);
      await db.highlight_clips.update({ where: { id: clip.id }, data: { revision: 5 } });
    },
  };
  expect(await cutClip(tools({ storage: late }), { id: clip.id })).toBe('obsolete');
  expect(files.has(`highlights/${clip.id}/4.mp4`)).toBe(false);
  expect(files.has(clip.storage_key!)).toBe(true);

  const { id } = await startRun();
  await db.highlight_runs.update({ where: { id }, data: { deleted_at: new Date() } });
  expect(await findHighlights(tools(), { id })).toBe('obsolete');
  expect(cuts).toEqual([]);
}, 60_000);

it('nennt den Grund, wenn es nichts zu schneiden gibt', async () => {
  const quiet = await startRun();
  expect(
    await findHighlights(
      tools({ transcribe: async (_s, _t, onPart) => onPart(1, spoken.slice(0, 5)) }),
      quiet,
    ),
  ).toBe('no_speech');
  const dull = await startRun();
  expect(await findHighlights(tools({ choose: async () => [] }), dull)).toBe('no_highlights');
  expect(await run(dull.id)).toMatchObject({ status: 'failed', error: 'no_highlights' });
  const silent = await startRun(await convert(film('stumm.mp4', false)));
  expect(await findHighlights(tools(), silent)).toBe('no_speech');
}, 60_000);

it('erkennt den Text nur einmal, auch wenn die Auswahl zuerst scheitert', async () => {
  const { id } = await startRun();
  const down = async () => Promise.reject(new Error('überlastet'));
  await expect(findHighlights(tools({ choose: down }), { id })).rejects.toThrow('überlastet');
  expect((await run(id)).status).toBe('choosing');
  expect(await findHighlights(tools({ transcribe: down }), { id })).toBe('ready');

  const second = await startRun();
  await giveUpHighlights({ db }, second);
  expect(await run(second.id)).toMatchObject({ status: 'failed', error: 'interrupted' });
  const [clip] = (await run(id)).highlight_clips;
  await giveUpClip({ db }, clip!);
  expect((await run(id)).highlight_clips[0]!.status).toBe('failed');
});

it('setzt nach einem Neustart fort, wo die Spracherkennung war', async () => {
  const { id } = await startRun();
  const middle = 30_000;
  const early = spoken.filter((word) => word.to <= middle);
  const stop = new Error('beendet');
  await expect(
    findHighlights(
      tools({
        transcribe: async (_sound, _tools, onPart) => {
          onPart(middle, early);
          throw stop;
        },
      }),
      { id },
    ),
  ).rejects.toBe(stop);
  expect(heard.get(id)).toEqual({ done_ms: middle, words: early });

  let rest = 0;
  const late = spoken
    .slice(early.length)
    .map((word) => ({ ...word, from: word.from - middle, to: word.to - middle }));
  const transcribe: HighlightTools['transcribe'] = async (sound, _tools, onPart) =>
    onPart((rest = soundMs(sound)), late);
  expect(await findHighlights(tools({ transcribe }), { id })).toBe('ready');
  expect(rest).toBeGreaterThan(44_000);
  expect(rest).toBeLessThan(46_000);
  expect((await run(id)).words).toEqual(spoken);
  expect(heard.has(id)).toBe(false);
});

it('legt einen Auftrag beim Beenden zurück, ohne einen Versuch zu verbrauchen', async () => {
  const moved: (string | undefined)[] = [];
  const job = { moveToDelayed: async (_at: number, token?: string) => void moved.push(token) };
  const fail = async () => {
    throw new Error('kaputt');
  };
  const running = new AbortController();
  await expect(unlessStopped(job, 't', running.signal, fail)).rejects.toThrow('kaputt');
  expect(moved).toEqual([]);
  running.abort();
  await expect(unlessStopped(job, 't', running.signal, fail)).rejects.toBeInstanceOf(DelayedError);
  expect(moved).toEqual(['t']);
  expect(await unlessStopped(job, 't', running.signal, async () => 'fertig')).toBe('fertig');
});

it('wartet auf das Umwandeln und glaubt der Dauer aus dem Browser nicht', async () => {
  const [one, two] = [await startRun(), await startRun()];
  await db.highlight_runs.update({ where: { id: two.id }, data: { deleted_at: new Date() } });
  const started: string[] = [];
  const start = async (job: { id: string }) => started.push(job.id);
  await releaseHighlights({ db }, { id: media_id }, true, start);
  expect(started).toEqual([one.id]);
  await releaseHighlights({ db }, { id: media_id }, false, start);
  expect(await run(one.id)).toMatchObject({ status: 'failed', error: 'interrupted' });

  const short = await startRun();
  await db.highlight_runs.update({ where: { id: short.id }, data: { source_ms: 10_000 } });
  expect(await findHighlights(tools(), short)).toBe('interrupted');
});

it('startet die Spracherkennung als eigenes Programm', async () => {
  const program = join(folder, 'nachbildung.mjs');
  writeFileSync(
    program,
    `const [model, sound, threads] = process.argv.slice(2);
     console.log(JSON.stringify({ done_ms: 500, words: [{ from: 0, to: 400, text: model }] }));
     console.log(JSON.stringify({ done_ms: 900, words: [{ from: 500, to: 900, text: sound + threads }] }));
     if (model === 'kaputt') process.exit(3);`,
  );
  const parts: [number, string][] = [];
  await createTranscribe('modell', program)('ton', { threads: 3 }, (ms, [word]) =>
    parts.push([ms, word!.text]),
  );
  expect(parts).toEqual([
    [500, 'modell'],
    [900, 'ton3'],
  ]);
  await expect(createTranscribe('kaputt', program)('ton', { threads: 1 }, () => {})).rejects.toThrow();
});

it('teilt den Ton in Pausen und setzt Silben zusammen', () => {
  const sound = new Float32Array(WINDOW).fill(0.5);
  const pause = 25 * SAMPLE_RATE;
  sound.fill(0, pause, pause + SAMPLE_RATE / 5);
  expect(quietCut(sound)).toBe(pause + SAMPLE_RATE / 10);
  const tokens = [' Al', 'les', ' hat', ',', 'der', '116', ' ', ' gut', '.'];
  expect(
    toWords({ tokens, timestamps: tokens.map((_, i) => i), durations: tokens.map(() => 0.5) }, 1000),
  ).toEqual([
    { from: 1000, to: 2500, text: 'Alles' },
    { from: 3000, to: 5500, text: 'hat,der' },
    { from: 6000, to: 6500, text: '116' },
    { from: 8000, to: 8500, text: 'gut.' },
  ]);
});

it('macht aus der Antwort von OpenAI brauchbare Stellen', () => {
  const list = sentences(spoken);
  expect(list).toHaveLength(14);
  expect(transcript(list).split('\n')[13]).toMatch(/^14 \[1:05\] w130 /);
  const texts = { title: ' Titel ', reason: 'r', post_text: 'p' };
  const take = (...pairs: [number, number][]) =>
    toPassages({ clips: pairs.map(([first, last]) => ({ first, last, ...texts })) }, list, 70_000).map(
      ({ starts_at_ms, ends_at_ms }) => [starts_at_ms, ends_at_ms],
    );
  expect(take([3, 6], [5, 8], [7, 8])).toEqual([
    [9850, 30_250],
    [29_850, 40_250],
  ]);
  expect(take([14, 14], [0, 3], [40, 41], [5, 4])).toEqual([[64_850, 70_000]]);
  // Länger als 90 Sekunden: endet mit dem letzten Satz, der noch passt.
  const long = sentences(
    Array.from({ length: 20 }, (_, i) => ({ from: i * 10_000, to: i * 10_000 + 9000, text: 'Satz.' })),
  );
  expect(toPassages({ clips: [{ first: 1, last: 20, ...texts }] }, long, 200_000)[0]).toMatchObject({
    starts_at_ms: 0,
    ends_at_ms: 89_350,
    title: 'Titel',
  });
});

it('fragt OpenAI nur mit dem Text und verwirft eine Ablehnung', async () => {
  const asked: { input: string; model: string; store: boolean }[] = [];
  const used: ChoiceUsage[] = [];
  let reason: string | null = null;
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    asked.push(JSON.parse(body));
    const clips = [{ first: 2, last: 4, title: 'Mut', reason: 'Klar', post_text: 'Text #mut' }];
    const part =
      reason === 'refusal'
        ? { type: 'refusal', refusal: 'Nein' }
        : { type: 'output_text', text: JSON.stringify({ clips }), annotations: [] };
    response.setHeader('content-type', 'application/json').end(
      JSON.stringify({
        ...{ id: 'resp_1', object: 'response', model: asked.at(-1)!.model },
        status: reason && reason !== 'refusal' ? 'incomplete' : 'completed',
        incomplete_details: reason && reason !== 'refusal' ? { reason } : null,
        usage: {
          ...{ input_tokens: 900, output_tokens: 300, total_tokens: 1200 },
          input_tokens_details: { cached_tokens: 100 },
          output_tokens_details: { reasoning_tokens: 120 },
        },
        output: [{ id: 'msg_1', type: 'message', role: 'assistant', status: 'completed', content: [part] }],
      }),
    );
  }).listen(0);
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const choose = createChoose({ db, apiKey: 'test', baseURL, onUsage: (usage) => used.push(usage) });
  try {
    expect(await choose(spoken, 75_000, 'de')).toEqual([
      { title: 'Mut', reason: 'Klar', post_text: 'Text #mut', starts_at_ms: 4850, ends_at_ms: 20_250 },
    ]);
    expect(asked[0]).toMatchObject({ model: AI_DEFAULT_MODEL, store: false });
    expect(asked[0]!.input).toContain('2 [0:05] w10 w11');
    expect(JSON.stringify(asked[0])).not.toMatch(/mira|clip@example/i);
    expect(used).toEqual([
      {
        model: AI_DEFAULT_MODEL,
        words: spoken.length,
        input_tokens: 900,
        output_tokens: 300,
        reasoning_tokens: 120,
      },
    ]);
    reason = 'refusal';
    expect(await choose(spoken, 75_000, 'en')).toEqual([]);
    reason = 'content_filter';
    expect(await choose(spoken, 75_000, 'en')).toEqual([]);
    reason = 'max_output_tokens';
    await expect(choose(spoken, 75_000, 'en')).rejects.toThrow('max_output_tokens');
    const [usage] = await db.$queryRaw<Record<string, number | bigint>[]>`
    select requests, succeeded, failed, measured, input_tokens, output_tokens, cached_tokens, reasoning_tokens
    from ai_usage_daily where feature='highlights' and model=${AI_DEFAULT_MODEL}`;
    expect(usage).toEqual({
      requests: 4,
      succeeded: 1,
      failed: 3,
      measured: 4,
      input_tokens: 3600n,
      output_tokens: 1200n,
      cached_tokens: 400n,
      reasoning_tokens: 480n,
    });

    await db.$executeRaw`insert into ai_settings (feature, model, enabled, revision, daily_limit)
    values ('highlights', 'test', false, 1, 5)`;
    expect(await choose(spoken, 75_000, 'de')).toBeNull();
    const { id } = await startRun();
    expect(await findHighlights(tools({ choose }), { id })).toBe('interrupted');
    expect((await run(id)).status).toBe('failed');
    await db.$executeRaw`update ai_settings set enabled=true, revision=2 where feature='highlights'`;
    reason = null;
    expect(await choose(spoken, 75_000, 'de')).toHaveLength(1);
    expect(asked.at(-1)?.model).toBe('test');
    expect(await choose(spoken, 75_000, 'de')).toBeNull();
    expect(asked).toHaveLength(5);
  } finally {
    server.close();
    await db.$executeRaw`delete from ai_settings where feature='highlights'`;
  }
});

it('rechnet Bildausschnitt, Dateiteile und Untertitel richtig aus', () => {
  expect(framingFilter(1920, 1080, 'fill', 100)).toMatch(/^crop=608:1080:1312:0,/);
  const camera = { moves: [{ at: 0, x: 0.25 }], file: 'k.txt' };
  expect(framingFilter(1920, 1080, 'follow', 50, camera)).toMatch(
    /^sendcmd=f=k.txt,crop=608:1080:480:0:exact=1,/,
  );
  expect(framingFilter(1920, 1080, 'follow', 50)).toMatch(/^crop=608:1080:656:0,/);
  expect(framingFilter(1080, 1920, 'fill', 0)).toMatch(/^crop=1080:1920:0:0,/);
  const list = String(files.get(videoKeys(media_id).playlist('high')));
  const parts = neededParts(list, 20_000, 28_000);
  expect(parts.offsetMs).toBe(18_000);
  expect(parts.to).toBeLessThan(files.get(videoKeys(media_id).file('high'))!.length);
  expect(() => neededParts(list, 90_000, 95_000)).toThrow();

  const text = clipOverlay({
    words: [
      { from: 1000, to: 1400, text: '{\\b1}Hallo' },
      { from: 1500, to: 1900, text: 'du' },
    ],
    ...{ start: 500, length: 10_000, link: 'mira.aera.example' },
  });
  expect(text).toContain('0:00:00.50,0:00:01.00,Text');
  expect(text).toContain('0:00:01.00,0:00:01.90,Text');
  expect(text).toContain('(/b1)Hallo');
  expect(text).toContain('0:00:00.00,0:00:10.00,Link,,0,0,0,,mira.aera.example');
});
