import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { FAN_VIDEO_MAX_MS } from '@aera/core/inbox';
import { rowJob } from '@aera/core/queues';
import type { Storage } from '@aera/core/storage';
import {
  allVideoKeys,
  RENDITIONS,
  VIDEO_MAX_MS,
  videoKeys,
  type Conversion,
  type Rendition,
} from '@aera/core/video';
import type { Db } from '@aera/db';
import { z } from 'zod';
import { imageFiles, variantRows } from './image';
import { scanMedia, type ScanDeps } from './scan';
import type { Turns } from './video-turns';

export interface VideoTools {
  db: Db;
  storage: Storage;
  /** So viele Kerne darf ein Video höchstens beanspruchen. */
  threads: number;
  /** Bricht beim Beenden des Workers ab. Der Auftrag beginnt danach von vorn. */
  signal?: AbortSignal;
  /** Gibt ein aufwendiges Video an die Schlange für lange ab. Fehlt, wenn es gleich hier an der Reihe ist. */
  defer?: (id: string) => Promise<unknown>;
  /** Nur in der Schlange für lange: Kurze Videos dürfen dazwischen. */
  turns?: Turns;
  /** Stand für den Editor. */
  showProgress?: (id: string, conversion: Conversion) => Promise<unknown>;
}

/** Zum Umwandeln braucht es dazu die Prüfung des Originals. */
export type ConvertTools = VideoTools & ScanDeps;

/** Kurze Seite des Bildes und Datenrate, höchstens. Weniger braucht es bei ruhigen Bildern von selbst. */
const SIZES: Record<Rendition, { side: number; crf: number; kbits: number; fps: number }> = {
  high: { side: 1080, crf: 23, kbits: 4500, fps: 60 },
  low: { side: 480, crf: 25, kbits: 1000, fps: 30 },
};
/** 8K im Format 16:9. */
const MAX_PIXELS = 7680 * 4320;
const SEGMENT_SECONDS = 6;
/** Ab diesem Aufwand gilt ein Video als lang, gemessen in Sekunden Full HD mit 30 Bildern. */
const LONG_WORK = 5 * 60;
/** So oft meldet ffmpeg, wie weit es ist. */
const REPORT_SECONDS = 2;
/** Nur Behälter, die ein Video in einer Datei tragen. Wiedergabelisten könnten auf fremde Adressen zeigen. */
const INPUT = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm'];

/** Die Datei ist kein brauchbares Video: Ein neuer Versuch ändert daran nichts. */
export class Unusable extends Error {}

/** Läuft mit der tiefsten Priorität, damit die Seite auf demselben Server immer vorgeht. */
export function run(
  program: string,
  args: string[],
  { signal, turns }: Pick<VideoTools, 'signal' | 'turns'>,
  onOutput?: (part: string) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn('nice', ['-n', '19', program, ...args], {
      signal,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    turns?.attach(child);
    let out = '';
    let problem = '';
    child.stdout.on('data', (part) => (onOutput ? onOutput(String(part)) : (out += part)));
    child.stderr.on('data', (part) => (problem = (problem + part).slice(-2000)));
    child.on('error', reject);
    child.on('close', (code, killed) => {
      if (code === 0) resolve(out);
      // 126 und 127: Das Programm fehlt oder lässt sich nicht starten. Das liegt so wenig am Video wie eine volle Platte.
      else if (killed || code === null || [126, 127].includes(code) || problem.includes('No space left'))
        reject(new Error(`${program} brach ab: ${killed ?? code} ${problem}`));
      else reject(new Unusable(problem));
    });
  });
}

const number = z.coerce.number();
const probed = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      sample_aspect_ratio: z.string().optional(),
      color_transfer: z.string().optional(),
      color_primaries: z.string().optional(),
      color_space: z.string().optional(),
      avg_frame_rate: z.string().optional(),
      disposition: z.object({ attached_pic: z.number().optional() }).optional(),
      side_data_list: z.array(z.object({ rotation: number.optional() })).optional(),
    }),
  ),
  format: z.object({ duration: number.optional() }),
});

const known = (color?: string) => (color && color !== 'unknown' ? color : undefined);

export async function inspect(file: string, tools: Pick<VideoTools, 'signal' | 'turns'>) {
  const args = ['-v', 'error', ...INPUT, '-show_streams', '-show_format', '-of', 'json', file];
  const { streams, format } = probed.parse(JSON.parse(await run('ffprobe', args, tools)));
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!video?.width || !video.height) throw new Unusable('kein Bild');
  if (video.width * video.height > MAX_PIXELS) throw new Unusable('zu gross');
  const [x = 1, y = 1] = (video.sample_aspect_ratio ?? '1:1').split(':').map(Number);
  const wide = video.width * (x > 0 && y > 0 ? x / y : 1);
  const turned = video.side_data_list?.some((s) => Math.abs(s.rotation ?? 0) % 180 === 90);
  const [frames = 0, per = 0] = (video.avg_frame_rate ?? '').split('/').map(Number);
  const seconds = format.duration ?? 0;
  return {
    /** Grösse, Bildrate und Länge zusammen. Kleine Bilder zählen wie Full HD, weil auch sie zwei Fassungen brauchen. */
    work:
      seconds *
      Math.max(1, (video.width * video.height) / (1920 * 1080)) *
      Math.max(1, (per ? frames / per : 30) / 30),
    index: streams.indexOf(video),
    width: turned ? video.height : wide,
    height: turned ? wide : video.height,
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
    /** HDR, etwa vom iPhone. Ohne Umrechnung sähe es blass aus. */
    hdr: ['smpte2084', 'arib-std-b67'].includes(video.color_transfer ?? '') && {
      color_primaries: known(video.color_primaries) ?? HDR_COLORS.color_primaries,
      color_space: known(video.color_space) ?? HDR_COLORS.color_space,
    },
    duration_ms: format.duration && Math.round(format.duration * 1000),
  };
}

export const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
/** Ohne Angabe gilt, was HDR fast immer verwendet. Sonst bricht zscale ab. */
const HDR_COLORS = { color_primaries: 'bt2020', color_space: 'bt2020nc' };
const TONEMAP =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,';

/** Wandelt in H.264 und AAC um, in Abschnitten von sechs Sekunden für adaptives Streaming (HLS). */
function convertArgs(
  source: string,
  folder: string,
  info: Awaited<ReturnType<typeof inspect>>,
  threads: number,
) {
  const side = Math.min(info.width, info.height);
  // Eine kleine Fassung lohnt sich nur, wenn sie deutlich kleiner ist.
  const names = RENDITIONS.filter((name) => name === 'high' || side > SIZES.low.side * 1.2);
  const scale = (name: Rendition) => {
    const factor = Math.min(1, SIZES[name].side / side);
    return `scale=${even(info.width * factor)}:${even(info.height * factor)}`;
  };
  // Erst verkleinern, dann die Farben umrechnen: In 4K wäre das die vierfache Arbeit. Die kleine Fassung entsteht aus der
  // grossen.
  const tonemap =
    info.hdr &&
    `setparams=color_primaries=${info.hdr.color_primaries}:colorspace=${info.hdr.color_space},${TONEMAP}`;
  const filter = [
    `[0:${info.index}]${scale('high')}:flags=area,${tonemap || ''}setsar=1,format=yuv420p,split=${names.length}[high]${names.length > 1 ? '[rest]' : ''}`,
    ...(names.length > 1 ? [`[rest]${scale('low')},setsar=1[low]`] : []),
  ].join(';');
  const n = String(threads);
  return [
    ...['-nostdin', '-hide_banner', '-loglevel', 'error', '-y'],
    ...['-nostats', '-stats_period', String(REPORT_SECONDS), '-progress', 'pipe:1'],
    ...['-threads', n, ...INPUT, '-i', source],
    ...['-filter_complex_threads', n, '-filter_complex', filter],
    ...names.flatMap((name) => ['-map', `[${name}]`, ...(info.hasAudio ? ['-map', '0:a:0'] : [])]),
    ...['-map_metadata', '-1', '-map_chapters', '-1'],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-threads', n],
    ...names.flatMap((name, i) => {
      const { crf, kbits, fps } = SIZES[name];
      return [
        ...[`-crf:v:${i}`, String(crf), `-maxrate:v:${i}`, `${kbits}k`, `-bufsize:v:${i}`, `${kbits * 2}k`],
        ...[`-fpsmax:v:${i}`, String(fps)],
      ];
    }),
    // Beide Fassungen wechseln an denselben Stellen, sonst ruckelt es beim Umschalten.
    ...['-force_key_frames', `expr:gte(t,n_forced*${SEGMENT_SECONDS})`],
    ...['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'],
    ...['-f', 'hls', '-hls_time', String(SEGMENT_SECONDS), '-hls_playlist_type', 'vod'],
    ...['-hls_segment_type', 'fmp4', '-hls_flags', 'single_file+independent_segments'],
    ...['-hls_segment_filename', join(folder, '%v.mp4'), '-master_pl_name', 'master.m3u8'],
    '-var_stream_map',
    names.map((name, i) => `v:${i},${info.hasAudio ? `a:${i},` : ''}name:${name}`).join(' '),
    join(folder, '%v.m3u8'),
  ];
}

/** Rechnet aus den Meldungen von ffmpeg aus, wie lange es noch dauert, und meldet es laufend. */
export function follow(id: string, duration_ms: number | undefined, { showProgress, turns }: VideoTools) {
  const working = () => performance.now() - (turns?.pausedMs() ?? 0);
  const start = working();
  let percent = 0;
  let seconds_left: number | null = null;
  const tell = () => {
    const state = turns?.paused() ? 'paused' : 'running';
    // Eine verpasste Meldung darf das Video nicht aufhalten.
    showProgress?.(id, { state, percent, seconds_left }).catch(() => {});
  };
  tell();
  const timer = setInterval(tell, REPORT_SECONDS * 1000);
  /** Bis zu dieser Stelle im Video ist die Arbeit gemacht. */
  const reach = (at: number) => {
    if (!at || !duration_ms) return;
    const share = Math.min(0.99, at / duration_ms);
    const spent = (working() - start) / 1000;
    percent = Math.floor(share * 100);
    // Ganz am Anfang wäre die Angabe geraten.
    if (spent >= 5 && share >= 0.01) seconds_left = Math.ceil((spent / share) * (1 - share));
  };
  return {
    reach,
    read: (part: string) => reach(Number(/out_time_us=(\d+)/.exec(part)?.[1] ?? 0) / 1000),
    stop: () => clearInterval(timer),
  };
}

/**
 * Wandelt ein hochgeladenes Video auf dem eigenen Server in zwei Fassungen um und nimmt ein Standbild daraus. Das Original
 * wird danach gelöscht.
 */
export async function processVideo(tools: ConvertTools, data: unknown) {
  const { db, storage, threads, signal, defer } = tools;
  const { id } = rowJob.parse(data);
  const media = await db.media_assets.findUnique({ where: { id } });
  // Umgewandelt, aber am Ausschnitt gescheitert: Der neue Versuch holt nur ihn nach.
  if (media?.status === 'ready') return makeClip(tools, data);
  if (media?.status !== 'processing' || !media.storage_key) return 'obsolete';
  // Vor dem Umwandeln, denn danach ist das Original weg. Bei einem Treffer bleibt es als Beleg.
  if ((await scanMedia(tools, media, media.storage_key)) === 'blocked') return 'blocked';
  // Ohne Creator stammt es von einem Fan aus einem Gespräch. Gerundete Dauern sollen nicht daran scheitern.
  const longest = media.creator_id ? VIDEO_MAX_MS : FAN_VIDEO_MAX_MS + 1000;
  const folder = await mkdtemp(join(tmpdir(), 'aera-video-'));
  try {
    const source = join(folder, 'original');
    await pipeline(await storage.getStream(media.storage_key), createWriteStream(source), { signal });
    const info = await inspect(source, tools);
    if (info.duration_ms && info.duration_ms > longest) throw new Unusable('zu lang');
    if (defer && info.work > LONG_WORK) {
      await defer(id);
      return 'deferred';
    }
    const follower = follow(id, info.duration_ms, tools);
    await run('ffmpeg', convertArgs(source, folder, info, threads), tools, follower.read).finally(
      follower.stop,
    );

    const best = join(folder, 'high.mp4');
    const result = await inspect(best, tools);
    if (!result.duration_ms || result.duration_ms > longest) throw new Unusable('ohne Dauer oder zu lang');
    // Ganz am Anfang ist das Bild oft noch schwarz.
    const at = Math.min(3, result.duration_ms / 1000 / 4).toFixed(2);
    const still = join(folder, 'still.png');
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-ss', at, '-i', best, '-frames:v', '1', still], tools);
    const images = await imageFiles(id, await readFile(still), media.purpose);

    const keys = videoKeys(id);
    for (const name of RENDITIONS) {
      const playlist = join(folder, `${name}.m3u8`);
      if (!(await access(playlist).then(() => true, () => false))) continue; // prettier-ignore
      await storage.putStream(keys.file(name), createReadStream(join(folder, `${name}.mp4`)), 'video/mp4');
      await storage.put(keys.playlist(name), await readFile(playlist), 'application/vnd.apple.mpegurl');
    }
    const master = await readFile(join(folder, 'master.m3u8'));
    await storage.put(keys.master, master, 'application/vnd.apple.mpegurl');
    for (const image of images) await storage.put(image.key, image.body, image.type);
    // Inzwischen kann das Konto gelöscht oder das Video gesperrt sein.
    const now = await db.media_assets.findUnique({ where: { id }, select: { status: true } });
    if (now?.status !== 'processing') {
      await storage.remove([media.storage_key, ...allVideoKeys(id), ...images.map((image) => image.key)]);
      return 'obsolete';
    }
    await db.$transaction([
      db.media_variants.deleteMany({ where: { media_id: id } }),
      db.media_variants.createMany({ data: variantRows(id, images) }),
      db.media_assets.update({
        where: { id },
        data: {
          status: 'ready',
          // Die beste Fassung ist auch die Datei für den Export.
          storage_key: keys.file('high'),
          mime_type: 'video/mp4',
          width: result.width,
          height: result.height,
          duration_ms: result.duration_ms,
        },
      }),
    ]);
    await storage.remove([media.storage_key]);
    // Liest den Eintrag neu: Vielleicht hat der Creator den Ausschnitt erst während des Umwandelns gewählt.
    await makeClip(tools, data);
    return 'ready';
  } catch (err) {
    if (!(err instanceof Unusable)) throw err;
    await db.media_assets.update({ where: { id }, data: { status: 'failed', storage_key: null } });
    await storage.remove([media.storage_key]);
    return 'failed';
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Freier Ausschnitt der ersten Sekunden eines gesperrten Videos (M-4). Er ist eine eigene Datei: Ein Link auf das ganze
 * Video mit der Bitte, früher aufzuhören, würde alles verraten.
 */
export async function makeClip(tools: VideoTools, data: unknown) {
  const { db, storage, threads, signal } = tools;
  const { id } = rowJob.parse(data);
  const media = await db.media_assets.findUnique({ where: { id } });
  if (media?.status !== 'ready' || !media.preview_seconds) return 'obsolete';
  const seconds = media.preview_seconds;
  const keys = videoKeys(id);
  // Nur so viel vom Anfang holen, wie der Ausschnitt braucht.
  let end = 0;
  let time = 0;
  for (const [, length, bytes, start] of String(await storage.get(keys.playlist('high'))).matchAll(
    /#EXTINF:([\d.]+),\n#EXT-X-BYTERANGE:(\d+)@(\d+)/g,
  )) {
    end = Number(start) + Number(bytes);
    time += Number(length);
    if (time >= seconds) break;
  }
  const folder = await mkdtemp(join(tmpdir(), 'aera-video-'));
  try {
    const source = join(folder, 'start.mp4');
    const clip = join(folder, 'clip.mp4');
    await pipeline(await storage.getStream(keys.file('high'), end), createWriteStream(source), { signal });
    const n = String(threads);
    const side = Math.min(media.width!, media.height!);
    const factor = Math.min(1, 720 / side);
    await run(
      'ffmpeg',
      [
        ...['-nostdin', '-v', 'error', '-threads', n, '-i', source, '-t', String(seconds)],
        ...['-vf', `scale=${even(media.width! * factor)}:${even(media.height! * factor)}`],
        ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-maxrate', '2500k', '-bufsize', '5000k'],
        ...['-threads', n, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', clip],
      ],
      tools,
    );
    // Der Name wechselt mit der Länge, damit kein Zwischenspeicher den alten Ausschnitt zeigt.
    const storage_key = `videos/${id}/clip-${seconds}.mp4`;
    await storage.putStream(storage_key, createReadStream(clip), 'video/mp4');
    const now = await db.media_assets.findUnique({ where: { id } });
    if (now?.status !== 'ready' || now.preview_seconds !== seconds) {
      await storage.remove([storage_key]);
      return 'obsolete';
    }
    const where = { media_id_kind: { media_id: id, kind: 'preview_clip' } };
    const file = { storage_key, mime_type: 'video/mp4' };
    await db.media_variants.upsert({
      where,
      create: { ...where.media_id_kind, ...file },
      update: file,
    });
    return 'ready';
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
