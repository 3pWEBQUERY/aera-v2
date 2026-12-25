import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { findCamera, planCamera, type Face, type Move, type Sample } from '../src/camera';

const folder = mkdtempSync(join(tmpdir(), 'aera-kamera-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const face = (middle: number, w = 0.1): Face => ({ x: middle - w / 2, y: 0.2, w, h: w * 1.3 });
/** Fünf Bilder je Sekunde. */
const film = (seconds: number, faces: (at: number) => Face[]): Sample[] =>
  Array.from({ length: seconds * 5 }, (_, i) => ({ at: i / 5, faces: faces(i / 5) }));
const VIEW = 0.32;
const plan = (samples: Sample[], cuts: number[] = []) =>
  planCamera(samples, { view: VIEW, cuts, length: samples.length / 5, rest: 0.34, pixel: 1 / 1920 });
/** Mitte des Ausschnitts zu einer Zeit. */
const look = (moves: Move[], at: number) => moves.findLast((move) => move.at <= at)!.x + VIEW / 2;

it('steht still, solange die Person nur ein wenig wackelt', () => {
  const moves = plan(film(20, (at) => [face(0.6 + 0.03 * Math.sin(at * 4))]));
  expect(moves).toHaveLength(1);
  expect(look(moves, 5)).toBeCloseTo(0.6, 1);
});

it('gleitet ruhig mit, ohne zu springen oder umzukehren', () => {
  const moves = plan(film(20, (at) => [face(0.2 + 0.6 * Math.min(1, Math.max(0, (at - 6) / 6)))]));
  expect(look(moves, 1)).toBeCloseTo(0.2, 1);
  expect(look(moves, 19)).toBeCloseTo(0.8, 1);
  for (const [i, { x }] of moves.entries()) {
    if (!i) continue;
    expect(x).toBeGreaterThan(moves[i - 1]!.x);
    expect(x - moves[i - 1]!.x).toBeLessThan(0.01);
  }
  // Die Person bleibt unterwegs im Bild.
  for (let at = 0; at < 20; at += 0.5)
    expect(Math.abs(look(moves, at) - (0.2 + 0.6 * Math.min(1, Math.max(0, (at - 6) / 6))))).toBeLessThan(
      0.1,
    );
});

it('springt bei einem Schnitt genau dann', () => {
  const moves = plan(
    film(10, (at) => [face(at < 4.1 ? 0.2 : 0.8)]),
    [4.1],
  );
  expect(moves.map(({ at }) => at)).toEqual([0, 4.1]);
});

it('zeigt zwei nahe Personen zusammen und bei zwei entfernten die grössere', () => {
  expect(look(plan(film(10, () => [face(0.45), face(0.6)])), 5)).toBeCloseTo(0.525, 1);
  expect(look(plan(film(10, () => [face(0.2, 0.08), face(0.8, 0.12)])), 5)).toBeCloseTo(0.8, 1);
  // Ein kleines Gesicht im Hintergrund zählt nicht.
  expect(look(plan(film(10, () => [face(0.45, 0.12), face(0.6, 0.03)])), 5)).toBeCloseTo(0.45, 1);
});

it('überbrückt Lücken und bleibt in der Mitte, wenn niemand zu sehen ist', () => {
  const gaps = plan(film(20, (at) => (at % 4 < 1 ? [] : [face(0.7)])));
  expect(gaps).toHaveLength(1);
  expect(look(gaps, 0)).toBeCloseTo(0.7, 1);
  expect(plan(film(10, () => []))).toEqual([{ at: 0, x: expect.closeTo(0.34, 2) }]);
  // Am Rand bleibt der Ausschnitt im Bild.
  expect(plan(film(10, () => [face(0.98)]))[0]!.x).toBeCloseTo(1 - VIEW, 2);
});

it('findet ein echtes Gesicht und den Schnitt im Film', async () => {
  const file = join(folder, 'film.mp4');
  // Aufnahme der NASA, gemeinfrei. Erst links, nach dem Schnitt bei 3 Sekunden rechts vor hellem Grund, dann ist es weg.
  const picture = join(import.meta.dirname, 'astronautin.jpg');
  const color = (c: string, s: number) => ['-f', 'lavfi', '-i', `color=${c}:s=1280x720:r=30:d=${s}`];
  const graph = '[0][3]overlay=150:300[a];[1][3]overlay=850:300[b];[a][b][2]concat=n=3,format=yuv420p';
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', ...color('navy', 3), ...color('white', 3), ...color('black', 3), '-i', picture],
    ...['-filter_complex', graph, '-c:v', 'libx264', '-preset', 'ultrafast', file],
  ]);
  const moves = await findCamera(
    { threads: 2 },
    file,
    folder,
    { width: 1280, height: 720, index: 0 },
    { from: 1, length: 8, view: VIEW, rest: 0.34, pixel: 1 / 1280 },
  );
  expect(moves.map(({ at }) => at)).toEqual([0, 2, 5]);
  // Das Gesicht sitzt in der Aufnahme bei rund 120 von 260 Punkten.
  expect(look(moves, 1)).toBeCloseTo(270 / 1280, 1);
  expect(look(moves, 3)).toBeCloseTo(970 / 1280, 1);
  expect(moves[2]!.x).toBeCloseTo(0.34, 2);
}, 60_000);
