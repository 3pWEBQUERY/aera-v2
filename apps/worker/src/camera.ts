import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { even, INPUT, run, type VideoTools } from './video';

/*
 * Führt den Ausschnitt im Hochformat den Personen nach. Wie eine ruhige Kamera: Er steht still, solange die Person nahe
 * der Mitte bleibt, und gleitet sonst in einem Zug weiter. Bei einem Schnitt im Original springt er mit.
 *
 * Alle Orte und Breiten sind in Bildbreiten gemessen, alle Zeiten in Sekunden seit Beginn des Clips.
 */

export interface Face {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Sample {
  at: number;
  faces: Face[];
}
/** Zur Zeit `at` beginnt der sichtbare Teil bei `x`. */
export interface Move {
  at: number;
  x: number;
}

/** So oft wird nach Gesichtern gesucht. */
const SAMPLE_SECONDS = 0.2;
const FRAME_SIZE = 640;
/** So weit darf sich eine Person bewegen, bevor die Kamera ihr folgt, gemessen am sichtbaren Teil. */
const SLACK = 0.24;
/** Mehrere Personen sind zusammen zu sehen, wenn sie höchstens so viel davon brauchen. */
const GROUP_MAX = 0.9;
/** Liegt die nächste Person weiter weg, springt der Ausschnitt, statt über das leere Bild zu fahren. */
const JUMP = 0.6;
const GLIDE_SECONDS = 0.9;
/** So lange darf ein Gesicht fehlen, etwa beim Wegdrehen, und es bleibt dieselbe Person. */
const GAP_SECONDS = 1.2;
/** Kleinere Gesichter gehören zum Hintergrund, gemessen am grössten. */
const SMALL = 0.45;
const COMMANDS_PER_SECOND = 60;

const middle = ({ x, w }: Face) => x + w / 2;
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

interface Track {
  /** Gesicht je Bild, mit Lücken. */
  faces: Map<number, Face>;
  first: number;
  last: number;
  weight: number;
}
/** Verbindet Gesichter über die Bilder einer Einstellung hinweg zu Personen. */
function trackFaces(samples: Sample[]) {
  const tracks: Track[] = [];
  for (const [i, { at, faces }] of samples.entries()) {
    const free = new Set(faces);
    const near = tracks
      .filter((track) => at - samples[track.last]!.at <= GAP_SECONDS)
      .flatMap((track) => {
        const last = track.faces.get(track.last)!;
        return faces.map((face) => {
          const away = Math.hypot(middle(face) - middle(last), face.y + face.h / 2 - last.y - last.h / 2);
          return { track, face, away: away / Math.max(face.w, last.w) };
        });
      })
      .filter(({ away }) => away < 1.2)
      .sort((a, b) => a.away - b.away);
    for (const { track, face } of near) {
      if (!free.has(face) || track.last === i) continue;
      free.delete(face);
      track.faces.set(i, face);
      track.last = i;
      track.weight += face.w * face.h;
    }
    for (const face of free)
      tracks.push({ faces: new Map([[i, face]]), first: i, last: i, weight: face.w * face.h });
  }
  // Ein einzelner Treffer ist oft gar kein Gesicht.
  const steady = tracks.filter((track) => track.faces.size > 1 || samples.length < 3);
  const size = (track: Track) => median([...track.faces.values()].map((face) => face.w));
  const largest = Math.max(...steady.map(size));
  return steady.filter((track) => size(track) >= largest * SMALL).sort((a, b) => b.weight - a.weight);
}

/** Gesicht zu einem Bild; in einer Lücke liegt es zwischen dem letzten und dem nächsten. */
function faceAt({ faces, first, last }: Track, i: number): Face | null {
  if (i < first || i > last) return null;
  const now = faces.get(i);
  if (now) return now;
  let [from, to] = [i, i];
  while (!faces.has(from)) from--;
  while (!faces.has(to)) to++;
  const [a, b] = [faces.get(from)!, faces.get(to)!];
  const mix = (key: keyof Face) => a[key] + ((b[key] - a[key]) * (i - from)) / (to - from);
  return { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') };
}

/** Wohin die Kamera in jedem Bild schauen sollte. Null, wo niemand zu sehen ist. */
function targets(samples: Sample[], view: number): (number | null)[] {
  const tracks = trackFaces(samples);
  const spans = samples.map((_, i) => {
    const faces = tracks.flatMap((track) => faceAt(track, i) ?? []);
    return { from: Math.min(...faces.map((f) => f.x)), to: Math.max(...faces.map((f) => f.x + f.w)) };
  });
  // Entweder die ganze Einstellung zeigt alle oder nur eine Person. Sonst ginge es ständig hin und her.
  const widths = spans.map(({ from, to }) => to - from).filter(Number.isFinite);
  if (widths.length && widths.every((width) => width <= view * GROUP_MAX))
    return spans.map(({ from, to }) => (Number.isFinite(from) ? (from + to) / 2 : null));
  let now: Track | undefined;
  return samples.map((_, i) => {
    if (!now || i > now.last) now = tracks.find((track) => faceAt(track, i));
    const face = now && faceAt(now, i);
    return face ? middle(face) : null;
  });
}

/** Weicher Weg durch alle Punkte, ohne über sie hinauszuschwingen (Fritsch und Carlson). */
function curve(points: Move[]) {
  const slopes = points.slice(1).map(({ at, x }, i) => (x - points[i]!.x) / (at - points[i]!.at));
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1], slopes[i]];
    return before === undefined || after === undefined || before * after <= 0
      ? 0
      : (2 * before * after) / (before + after);
  });
  return (at: number) => {
    const i = points.findLastIndex((point) => point.at <= at);
    if (i < 0) return points[0]!.x;
    const [a, b] = [points[i]!, points[i + 1]];
    if (!b) return a.x;
    const span = b.at - a.at;
    const s = (at - a.at) / span;
    return (
      a.x * (1 + 2 * s) * (1 - s) ** 2 +
      tangents[i]! * span * s * (1 - s) ** 2 +
      b.x * s ** 2 * (3 - 2 * s) +
      tangents[i + 1]! * span * s ** 2 * (s - 1)
    );
  };
}

/** Ruhiger Weg für einen Abschnitt ohne Sprung. */
function glide(points: Move[], from: number, to: number, view: number) {
  const calm = points.map(({ at }, i) => ({
    at,
    x: median(points.slice(Math.max(0, i - 2), i + 3).map(({ x }) => x)),
  }));
  const stands: { from: number; to: number; low: number; high: number }[] = [];
  for (const { at, x } of calm) {
    const stand = stands.at(-1);
    const [low, high] = stand ? [Math.min(stand.low, x), Math.max(stand.high, x)] : [x, x];
    if (stand && high - low <= view * SLACK) Object.assign(stand, { to: at, low, high });
    else stands.push({ from: at, to: at, low: x, high: x });
  }
  const keys = stands.flatMap((stand, i): Move[] => {
    const x = (stand.low + stand.high) / 2;
    const start = i ? (stands[i - 1]!.to + stand.from) / 2 + GLIDE_SECONDS / 2 : from;
    const next = stands[i + 1];
    const end = next ? (stand.to + next.from) / 2 - GLIDE_SECONDS / 2 : to;
    // Zu kurz zum Stehenbleiben: Die Kamera fährt durch.
    return end - start > 0.1
      ? [start, end].map((at) => ({ at, x }))
      : [{ at: (stand.from + stand.to) / 2, x }];
  });
  return curve(keys.filter((key, i) => !i || key.at > keys[i - 1]!.at));
}

/**
 * Plant den Weg des Ausschnitts. `view`: Breite des sichtbaren Teils, `cuts`: Schnitte im Original, `rest`: Beginn des
 * Ausschnitts, wo niemand zu sehen ist. `pixel`: kleinster Schritt.
 */
export function planCamera(
  samples: Sample[],
  {
    view,
    cuts,
    length,
    rest,
    pixel,
  }: { view: number; cuts: number[]; length: number; rest: number; pixel: number },
): Move[] {
  const moves: Move[] = [];
  const add = (at: number, x: number) => {
    const near = Math.round(Math.min(1 - view, Math.max(0, x)) / pixel) * pixel;
    if (moves.at(-1)?.x !== near) moves.push({ at, x: near });
  };
  const edges = [0, ...cuts.filter((at) => at > 0 && at < length), length];
  for (const [n, start] of edges.slice(0, -1).entries()) {
    const end = edges[n + 1]!;
    const shot = samples.filter(({ at }) => at >= start && at < end);
    const half = view / 2;
    const points = targets(shot, view).flatMap((x, i) =>
      x === null ? [] : { at: shot[i]!.at, x: Math.min(1 - half, Math.max(half, x)) },
    );
    if (!points.length) {
      add(start, rest);
      continue;
    }
    const jumps = points.flatMap(({ x }, i) =>
      i && Math.abs(x - points[i - 1]!.x) > view * JUMP ? [i] : [],
    );
    for (const [k, first] of [0, ...jumps].entries()) {
      const next = jumps[k];
      const from = first ? points[first]!.at : start;
      const to = next === undefined ? end : points[next]!.at;
      const where = glide(points.slice(first, next), from, to, view);
      for (let at = from; at < to; at += 1 / COMMANDS_PER_SECOND) add(at, where(at) - half);
    }
  }
  return moves;
}

const faceSchema = z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }));

/** Sucht die Personen in einer Stelle des Videos und plant danach den Weg. */
export async function findCamera(
  tools: Pick<VideoTools, 'signal' | 'turns' | 'threads'>,
  source: string,
  folder: string,
  { width, height, index }: { width: number; height: number; index: number },
  {
    from,
    length,
    view,
    rest,
    pixel,
  }: { from: number; length: number; view: number; rest: number; pixel: number },
) {
  const factor = FRAME_SIZE / Math.max(width, height);
  const [w, h] = [even(width * factor), even(height * factor)];
  const [frames, cutsFile, times] = ['bilder.raw', 'schnitte.txt', 'zeiten.txt'].map((name) =>
    join(folder, name),
  ) as [string, string, string];
  const n = String(tools.threads);
  await run(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-y', '-threads', n, ...INPUT, '-ss', from.toFixed(3), '-i', source],
      ...['-t', length.toFixed(3), '-map', `0:${index}`, '-vf'],
      [
        `scale=${w}:${h}:flags=area,setsar=1,format=yuv420p,scdet=t=10`,
        `metadata=print:key=lavfi.scd.time:file=${cutsFile}`,
        `select=isnan(prev_selected_t)+gte(t-prev_selected_t\\,${SAMPLE_SECONDS - 0.005})`,
        `metadata=print:key=lavfi.scd.mafd:file=${times}`,
      ].join(','),
      ...['-fps_mode', 'passthrough', '-pix_fmt', 'bgr24', '-f', 'rawvideo', frames],
    ],
    tools,
  );
  const seconds = async (file: string) =>
    [...(await readFile(file, 'utf8')).matchAll(/pts_time:([\d.]+)/g)].map(([, at]) => Number(at));
  const [cuts, taken] = await Promise.all([seconds(cutsFile), seconds(times)]);
  const program = new URL(import.meta.url.endsWith('.ts') ? './faces.ts' : './faces.js', import.meta.url);
  const args = [fileURLToPath(program), frames, String(w), String(h), n];
  const found = (await run(process.execPath, [...process.execArgv, ...args], tools)).trim().split('\n');
  const samples = taken.map((at, i) => ({ at, faces: faceSchema.parse(JSON.parse(found[i] ?? '[]')) }));
  return planCamera(samples, { view, cuts, length, rest, pixel });
}
