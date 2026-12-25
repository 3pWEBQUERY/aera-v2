import { open, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import type { Face } from './camera';

/*
 * Eigenes Programm: node faces.js <Bilder> <Breite> <Höhe> <Kerne>. Es findet Gesichter und erkennt nicht, wem sie
 * gehören. Für sich allein, weil die Laufzeit des Modells sich nicht mit jener der Spracherkennung vertragen muss und das
 * Rechnen sonst den Worker aufhielte.
 *
 * Die Bilder liegen roh hintereinander (bgr24) und passen in 640 mal 640. Je Bild geht eine Zeile JSON hinaus: die
 * Gesichter, gemessen in Bildbreiten.
 */

/** YuNet, Lizenz MIT, siehe models/LICENSE. */
const MODEL = fileURLToPath(new URL('../models/face_detection_yunet_2023mar.onnx', import.meta.url));
const SIZE = 640;
const SCORE_MIN = 0.7;
const OVERLAP_MAX = 0.3;

type Box = Face & { score: number };

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const both = Math.max(0, w) * Math.max(0, h);
  return both / (a.w * a.h + b.w * b.h - both);
};

const [frames, width, height, threads] = process.argv.slice(2);
const [w, h] = [Number(width), Number(height)];
const session = await InferenceSession.create(await readFile(MODEL), { intraOpNumThreads: Number(threads) });
const pixels = new Float32Array(3 * SIZE * SIZE);
const bytes = Buffer.alloc(w * h * 3);
const file = await open(frames!);
while ((await file.read(bytes, 0, bytes.length)).bytesRead === bytes.length) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 3; c++) pixels[(c * SIZE + y) * SIZE + x] = bytes[(y * w + x) * 3 + c]!;
  const out = await session.run({ input: new Tensor('float32', pixels, [1, 3, SIZE, SIZE]) });
  const values = (name: string) => out[name]!.data as Float32Array;
  const found: Box[] = [];
  for (const step of [8, 16, 32]) {
    const [cls, obj, box] = [values(`cls_${step}`), values(`obj_${step}`), values(`bbox_${step}`)];
    const across = SIZE / step;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.max(0, cls[i]!) * Math.max(0, obj[i]!));
      if (score < SCORE_MIN) continue;
      const [dx, dy, dw, dh] = box.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      const [bw, bh] = [Math.exp(dw) * step, Math.exp(dh) * step];
      const [cx, cy] = [((i % across) + dx) * step, (Math.floor(i / across) + dy) * step];
      found.push({ score, x: (cx - bw / 2) / w, y: (cy - bh / 2) / w, w: bw / w, h: bh / w });
    }
  }
  const faces: Box[] = [];
  for (const box of found.sort((a, b) => b.score - a.score))
    if (faces.every((face) => overlap(face, box) < OVERLAP_MAX)) faces.push(box);
  process.stdout.write(`${JSON.stringify(faces.map(({ x, y, w, h }) => ({ x, y, w, h })))}\n`);
}
await file.close();
