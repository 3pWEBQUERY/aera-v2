import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { AI_DEFAULT_MODEL } from '@aera/core/ai';
import {
  CLIP_HEIGHT,
  CLIP_WIDTH,
  clipKey,
  wordsBetween,
  wordsSchema,
  type Framing,
} from '@aera/core/highlights';
import { localeSchema, rowJob, type RowJob } from '@aera/core/queues';
import { videoKeys } from '@aera/core/video';
import { aiAvailable, aiSettings } from '@aera/db/ai';
import { siteUrl } from '@aera/db/domains';
import { z } from 'zod';
import { clipOverlay, copyFonts } from './captions';
import type { Choose } from './highlight-choice';
import type { Transcribe } from './speech';
import { findCamera, type Move } from './camera';
import {
  even,
  follow,
  INPUT,
  inspect,
  pictureOf,
  run,
  sizeOf,
  Unusable,
  type Original,
  type VideoTools,
} from './video';
import { SAMPLE_RATE } from './windows';

/** Text bis zu einer Stelle im Video. */
export const heardSchema = z.object({ done_ms: z.number(), words: wordsSchema });
type Heard = z.infer<typeof heardSchema>;

export interface HighlightTools extends VideoTools {
  webOrigin: string;
  /** Fehlen, solange der Server nicht dafür eingerichtet ist. */
  transcribe?: Transcribe;
  choose?: Choose;
  /** Merkt sich, was schon erkannt ist: Nach einem Neustart geht es dort weiter statt von vorn. */
  heard: {
    load: (id: string) => Promise<Heard | null>;
    save: (id: string, heard: Heard) => Promise<unknown>;
    clear: (id: string) => Promise<unknown>;
  };
  cutClip: (job: RowJob, revision: number) => Promise<unknown>;
  /** Fehler, die den Clip nicht verhindern. */
  report?: (err: unknown) => void;
}

/** Mit weniger Wörtern gibt es nichts auszuwählen, etwa bei reiner Musik. */
const WORDS_MIN = 20;
/** So oft wird festgehalten, was schon erkannt ist. */
const SAVE_MS = 20_000;

const inFolder = async <T>(task: (folder: string) => Promise<T>) => {
  const folder = await mkdtemp(join(tmpdir(), 'aera-highlights-'));
  try {
    return await task(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

/** Sucht in einem Video die besten Stellen: Ton holen, Text erkennen, Stellen wählen, Clips in Auftrag geben. */
export async function findHighlights(tools: HighlightTools, data: unknown, original?: Original) {
  const { db } = tools;
  const { id } = rowJob.parse(data);
  const row = await db.highlight_runs.findUnique({
    where: { id },
    include: { creators: true, users: true, highlight_clips: true, media_assets: true },
  });
  if (!row || row.deleted_at || row.status === 'failed') {
    await tools.heard.clear(id);
    return 'obsolete';
  }
  const order = (clips: { id: string; revision: number }[]) =>
    Promise.all(clips.map((clip) => tools.cutClip({ id: clip.id }, clip.revision)));
  // Nach einem Absturz kurz vor dem Ende: Die Clips stehen schon da, nur die Aufträge fehlen.
  if (row.status === 'ready') {
    await order(row.highlight_clips.filter((clip) => clip.status === 'queued'));
    return 'ready';
  }
  const open = { id, deleted_at: null };
  const fail = async (error: string) => {
    await db.highlight_runs.updateMany({
      where: open,
      data: { status: 'failed', error, finished_at: new Date() },
    });
    return error;
  };

  // Die Dauer aus dem Browser galt nur, bis das Video umgewandelt war. Wer dort eine kürzere angab, umginge die Grenze.
  const { status, duration_ms: converted } = row.media_assets;
  const duration_ms = original?.duration_ms ?? (status === 'ready' && converted);
  if (!duration_ms) return fail('interrupted');
  if (Number(duration_ms) > Number(row.source_ms) * 1.05 + 5000) return fail('interrupted');
  const { transcribe, choose } = tools;
  if (!transcribe || !choose) throw new Error('Highlights sind auf diesem Server nicht eingerichtet');
  if (!(await aiAvailable(db, await aiSettings(db, 'highlights', AI_DEFAULT_MODEL)))) {
    await tools.heard.clear(id);
    return fail('interrupted');
  }

  let words = row.words === null ? null : wordsSchema.parse(row.words);
  if (!words) {
    await db.highlight_runs.updateMany({ where: open, data: { status: 'transcribing' } });
    words = await listen(tools, row, transcribe, original);
    // Gespeichert, damit ein neuer Versuch bei der Auswahl beginnt.
    await db.highlight_runs.updateMany({ where: open, data: { words } });
    await tools.heard.clear(id);
  }
  if (words.length < WORDS_MIN) return fail('no_speech');

  await db.highlight_runs.updateMany({ where: open, data: { status: 'choosing' } });
  const locale = localeSchema.catch('de').parse(row.users?.locale ?? row.creators.locale);
  const passages = await choose(words, Number(row.source_ms), locale, tools.signal);
  if (passages === null) return fail('interrupted');
  if (!passages.length) return fail('no_highlights');
  const clips = await db.$transaction(async (tx) => {
    const { count } = await tx.highlight_runs.updateMany({
      where: open,
      data: { status: 'ready', finished_at: new Date() },
    });
    if (!count) return [];
    return tx.highlight_clips.createManyAndReturn({
      data: passages.map((passage, i) => ({
        ...passage,
        run_id: id,
        creator_id: row.creator_id,
        position: i + 1,
        words: wordsBetween(words, passage.starts_at_ms, passage.ends_at_ms),
      })),
    });
  });
  await order(clips);
  return clips.length ? 'ready' : 'obsolete';
}

/**
 * Sucht schon im Original, bevor ein langes Video umgewandelt wird. Die Clips sind so viel früher da. Was hier scheitert,
 * kommt nach dem Umwandeln nochmals dran.
 */
export async function searchOriginal(
  tools: HighlightTools,
  media_id: string,
  original: Original,
  report: (err: unknown, run: string) => void,
) {
  const { db, transcribe, choose, signal } = tools;
  if (!transcribe || !choose) return;
  const runs = await db.highlight_runs.findMany({
    where: {
      ...{ media_id, deleted_at: null },
      OR: [
        { status: { notIn: ['ready', 'failed'] } },
        { status: 'ready', highlight_clips: { some: { status: 'queued' } } },
      ],
    },
  });
  for (const { id } of runs) {
    try {
      await findHighlights(tools, { id }, original);
    } catch (err) {
      if (signal?.aborted) throw err;
      report(err, id);
      await db.highlight_runs.updateMany({
        where: { id, status: { notIn: ['ready', 'failed'] } },
        data: { status: 'queued' },
      });
    }
  }
}

/** Holt den Ton eines Videos und lässt ihn erkennen. Ohne Tonspur ist die Liste leer. */
async function listen(
  tools: HighlightTools,
  { id, media_id, source_ms }: { id: string; media_id: string; source_ms: bigint },
  transcribe: Transcribe,
  original?: Original,
) {
  const { storage, signal, heard } = tools;
  const keys = videoKeys(media_id);
  let known = (await heard.load(id)) ?? { done_ms: 0, words: [] };
  const from = known.done_ms;
  return inFolder(async (folder) => {
    const source = original?.file ?? join(folder, 'video.mp4');
    const sound = join(folder, 'ton.pcm');
    if (!original) {
      // Beide Fassungen haben denselben Ton; die kleine ist schneller geholt.
      const key = (await storage.size(keys.file('low'))) === null ? keys.file('high') : keys.file('low');
      await pipeline(await storage.getStream(key), createWriteStream(source), { signal });
    }
    if (!(await inspect(source, tools)).hasAudio) return [];
    // Beginnt der Ton später als das Bild, steht davor Stille. Sonst kämen die Untertitel zu früh.
    const format = ['-ar', String(SAMPLE_RATE), '-ac', '1', '-f', 's16le', sound];
    await run(
      'ffmpeg',
      [
        ...['-nostdin', '-v', 'error', ...INPUT, '-ss', String(from / 1000), '-i', source],
        ...['-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', ...format],
      ],
      tools,
    );
    if (!original) await rm(source);
    const follower = follow(id, Number(source_ms), tools, from);
    // Ein Fehler hier darf die Erkennung nicht aufhalten.
    const save = () => heard.save(id, known).catch(() => {});
    let saved = Date.now();
    try {
      await transcribe(sound, tools, (done, more) => {
        const later = more.map((word) => ({ ...word, from: word.from + from, to: word.to + from }));
        known = { done_ms: from + done, words: [...known.words, ...later] };
        follower.reach(known.done_ms);
        if (Date.now() - saved < SAVE_MS) return;
        saved = Date.now();
        void save();
      });
      return known.words;
    } catch (err) {
      await save();
      throw err;
    } finally {
      follower.stop();
    }
  });
}

/** Sichtbarer Teil im Hochformat. */
function cropOf(width: number, height: number) {
  const target = CLIP_WIDTH / CLIP_HEIGHT;
  return width / height > target
    ? { w: even(height * target), h: height }
    : { w: width, h: even(width / target) };
}
/** Bild im Hochformat: gefüllt und an den Seiten beschnitten, oder ganz vor einem unscharfen Hintergrund. */
export function framingFilter(
  width: number,
  height: number,
  framing: Framing,
  focus: number,
  /** Weg des Ausschnitts, falls er sich bewegt, und die Datei mit den Befehlen dazu. */
  camera?: { moves: Move[]; file: string },
) {
  const size = `${CLIP_WIDTH}:${CLIP_HEIGHT}`;
  const cropped = cropOf(width, height);
  const x = Math.round((width - cropped.w) * (focus / 100));
  const y = Math.round((height - cropped.h) / 2);
  if (camera?.moves.length)
    return [
      `sendcmd=f=${camera.file}`,
      // Ohne exact ginge es nur in Schritten von zwei Punkten.
      `crop=${cropped.w}:${cropped.h}:${Math.round(camera.moves[0]!.x * width)}:${y}:exact=1`,
      `scale=${size}:flags=bicubic,setsar=1`,
    ].join(',');
  const fill = `crop=${cropped.w}:${cropped.h}:${x}:${y}`;
  if (framing !== 'fit') return `${fill},scale=${size}:flags=bicubic,setsar=1`;
  // Der Hintergrund entsteht klein: unscharf ist er ohnehin, und so kostet er kaum Zeit.
  return [
    `split[hinten][vorn]`,
    `[hinten]${fill},scale=180:320,gblur=sigma=8,eq=brightness=-0.12,scale=${size}[grund]`,
    `[vorn]scale=${size}:force_original_aspect_ratio=decrease:force_divisible_by=2[bild]`,
    `[grund][bild]overlay=(W-w)/2:(H-h)/2,setsar=1`,
  ].join(';');
}

/** Teile der Datei, die ein Ausschnitt braucht: der Kopf und die Abschnitte, in denen er liegt. */
export function neededParts(playlist: string, startMs: number, endMs: number) {
  const [, headBytes, headStart] = /#EXT-X-MAP:.*BYTERANGE="(\d+)@(\d+)"/.exec(playlist) ?? [];
  if (!headBytes) throw new Error('Wiedergabeliste ohne Kopf');
  let time = 0;
  let from: number | null = null;
  let offsetMs = 0;
  let to = 0;
  for (const [, length, bytes, start] of playlist.matchAll(
    /#EXTINF:([\d.]+),\n#EXT-X-BYTERANGE:(\d+)@(\d+)/g,
  )) {
    const until = time + Number(length) * 1000;
    if (until > startMs && time < endMs) {
      if (from === null) {
        from = Number(start);
        offsetMs = time;
      }
      to = Number(start) + Number(bytes);
    }
    time = until;
  }
  if (from === null) throw new Unusable('Ausschnitt liegt hinter dem Ende');
  return { head: [Number(headStart), Number(headStart) + Number(headBytes)] as const, from, to, offsetMs };
}

/** Schneidet einen Clip und brennt Untertitel und Adresse ein. */
export async function cutClip(tools: HighlightTools, data: unknown) {
  const { db, storage, threads, signal, webOrigin } = tools;
  const { id } = rowJob.parse(data);
  const clip = await db.highlight_clips.findUnique({
    where: { id },
    include: { creators: true, highlight_runs: { include: { media_assets: true } } },
  });
  if (clip?.status !== 'queued') return 'obsolete';
  const { revision, starts_at_ms: start, ends_at_ms: end } = clip;
  const media = clip.highlight_runs.media_assets;
  const current = { id, revision };
  const length = end - start;
  try {
    return await inFolder(async (folder) => {
      const source = join(folder, 'teil.mp4');
      const overlay = join(folder, 'text.ass');
      const result = join(folder, 'clip.mp4');
      if (!['ready', 'processing'].includes(media.status) || !media.storage_key)
        throw new Unusable('Das Video ist weg');
      const keys = videoKeys(media.id);
      let offsetMs = 0;
      if (media.status === 'ready') {
        const parts = neededParts(String(await storage.get(keys.playlist('high'))), start, end);
        offsetMs = parts.offsetMs;
        for (const [flags, [from, to]] of [
          ['w', parts.head],
          ['a', [parts.from, parts.to]],
        ] as const)
          await pipeline(
            await storage.getStream(keys.file('high'), to, from),
            createWriteStream(source, { flags }),
            { signal },
          );
      }
      // Noch nicht umgewandelt: Dann aus dem Original, das der Worker vor der Suche geprüft hat.
      else await pipeline(await storage.getStream(media.storage_key), createWriteStream(source), { signal });
      const info = await inspect(source, tools);
      const { width, height } = sizeOf(info, 'high');
      const link = clip.show_link ? new URL(await siteUrl(db, webOrigin, clip.creators)).host : null;
      const words = clip.show_captions ? wordsSchema.parse(clip.words) : [];
      await copyFonts(folder);
      await writeFile(overlay, clipOverlay({ words, start, length, link }));
      const cropped = cropOf(width, height);
      const camera = { moves: [] as Move[], file: join(folder, 'kamera.txt') };
      if (clip.framing === 'follow' && cropped.w < width) {
        const view = cropped.w / width;
        try {
          camera.moves = await findCamera(tools, source, folder, info, {
            ...{ from: (start - offsetMs) / 1000, length: length / 1000 },
            ...{ view, rest: (1 - view) * (clip.focus / 100), pixel: 1 / width },
          });
        } catch (err) {
          if (signal?.aborted) throw err;
          // Lieber ein Clip mit festem Ausschnitt als keiner.
          tools.report?.(err);
        }
        // Kurz vorher, damit ein Schnitt schon im ersten Bild danach sitzt.
        const commands = camera.moves.map(
          ({ at, x }) => `${Math.max(0, at - 0.001).toFixed(4)} crop x ${Math.round(x * width)};`,
        );
        await writeFile(camera.file, commands.join('\n'));
      }
      const seconds = (ms: number) => (ms / 1000).toFixed(3);
      const n = String(threads);
      const filter = `${pictureOf(info)},${framingFilter(width, height, clip.framing as Framing, clip.focus, camera)},ass=${overlay}:fontsdir=${folder},format=yuv420p[v]`;
      await run(
        'ffmpeg',
        [
          ...['-nostdin', '-v', 'error', '-y', '-threads', n, ...INPUT],
          ...['-ss', seconds(start - offsetMs), '-i', source, '-t', seconds(length)],
          ...['-filter_complex_threads', n, '-filter_complex', filter, '-map', '[v]'],
          ...(info.hasAudio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k'] : []),
          ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-maxrate', '8M', '-bufsize', '16M'],
          ...['-fpsmax', '30', '-threads', n, '-map_metadata', '-1', '-movflags', '+faststart', result],
        ],
        tools,
      );
      const storage_key = clipKey(id, revision);
      const { size } = await stat(result);
      await storage.putStream(storage_key, createReadStream(result), 'video/mp4');
      const { count } = await db.highlight_clips.updateMany({
        where: current,
        data: { status: 'ready', storage_key, size_bytes: size },
      });
      // Inzwischen gelöscht oder wieder geändert: Für die neue Fassung gibt es einen eigenen Auftrag.
      const old = count ? clip.storage_key : storage_key;
      if (old && (count === 0 || old !== storage_key)) await storage.remove([old]);
      return count ? 'ready' : 'obsolete';
    });
  } catch (err) {
    if (!(err instanceof Unusable)) throw err;
    await db.highlight_clips.updateMany({ where: current, data: { status: 'failed' } });
    return 'failed';
  }
}

/** Alle Versuche sind gescheitert. Die Suche zählt dann nicht zum Verbrauch, und der Creator kann neu beginnen. */
export const giveUpHighlights = ({ db }: Pick<HighlightTools, 'db'>, { id }: RowJob) =>
  db.highlight_runs.updateMany({
    where: { id, status: { notIn: ['ready', 'failed'] } },
    data: { status: 'failed', error: 'interrupted', finished_at: new Date() },
  });
export const giveUpClip = ({ db }: Pick<HighlightTools, 'db'>, { id }: RowJob) =>
  db.highlight_clips.updateMany({ where: { id, status: 'queued' }, data: { status: 'failed' } });

/** Ein Video ist umgewandelt oder daran gescheitert: Suchen, die darauf gewartet haben, beginnen oder enden damit. */
export async function releaseHighlights(
  { db }: Pick<HighlightTools, 'db'>,
  { id: media_id }: RowJob,
  ready: boolean,
  start: (job: RowJob) => Promise<unknown>,
) {
  const runs = await db.highlight_runs.findMany({
    where: { media_id, status: { notIn: ['ready', 'failed'] }, deleted_at: null },
  });
  for (const { id } of runs) await (ready ? start({ id }) : giveUpHighlights({ db }, { id }));
}
