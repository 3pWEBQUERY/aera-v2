import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryStorage } from '@aera/core/testing';
import { videoKeys } from '@aera/core/video';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { scanMissing, type ScanDeps } from '../src/scan';
import type { Scanners } from '../src/scanners';
import { publishDuePosts } from '../src/scheduled-posts';
import { processVideo } from '../src/video';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let owner: { creator_id: string; uploaded_by: string };
const folder = mkdtempSync(join(tmpdir(), 'aera-probe-'));
const { files, storage } = createMemoryStorage();
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  const { id: uploaded_by } = await db.users.create({ data: { email: 'film@example.com' } });
  const creator = await db.creators.create({
    data: { owner_user_id: uploaded_by, handle: 'film', name: 'Film' },
  });
  owner = { creator_id: creator.id, uploaded_by };
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

/** Testbild mit Ton; `args` stehen vor der Ausgabe. */
function sample(name: string, size: string, seconds: number, args: string[] = [], sound = true) {
  const file = join(folder, name);
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=30:d=${seconds}`],
    ...(sound ? ['-f', 'lavfi', '-i', `sine=440:d=${seconds}`, '-c:a', 'aac'] : []),
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...args, file],
  ]);
  return readFileSync(file);
}
async function upload(body: Buffer) {
  const storage_key = `uploads/${randomUUID()}`;
  files.set(storage_key, body);
  const media = await db.media_assets.create({
    data: {
      ...owner,
      kind: 'video',
      purpose: 'content',
      status: 'processing',
      storage_key,
      file_name: 'film.mov',
      mime_type: 'video/quicktime',
      size_bytes: body.length,
    },
  });
  return { id: media.id, storage_key };
}
const alarms: string[] = [];
const checks: Omit<ScanDeps, 'db' | 'storage'> = {
  scanners: {},
  sendModeration: async () => {},
  sendAlarm: async ({ id }) => alarms.push(id),
  report: () => {},
};
const convert = (id: string, signal?: AbortSignal, scanners: Scanners = {}) =>
  processVideo({ ...checks, scanners, db, storage, threads: 2, signal }, { id });
const probe = (id: string, name: 'high' | 'low') => {
  const file = join(folder, 'probe.mp4');
  writeFileSync(file, files.get(videoKeys(id).file(name))!);
  const args = ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file];
  return execFileSync('ffprobe', args).toString().trim().split('\n');
};

it('wandelt ein Video in zwei Fassungen samt Standbild um', async () => {
  const { id, storage_key } = await upload(sample('quer.mp4', '1280x720', 14));
  expect(await convert(id)).toBe('ready');
  const keys = videoKeys(id);
  expect(probe(id, 'high')).toEqual(['h264,1280,720', 'aac']);
  expect(probe(id, 'low')).toEqual(['h264,854,480', 'aac']);
  const master = String(files.get(keys.master));
  expect(master).toMatch(/RESOLUTION=1280x720.*\nhigh\.m3u8\n/);
  expect(master).toMatch(/RESOLUTION=854x480.*\nlow\.m3u8\n/);
  // Beide wechseln an denselben Stellen.
  for (const name of ['high', 'low'] as const)
    expect(String(files.get(keys.playlist(name))).match(/#EXTINF:(\d+)/g)).toEqual([
      '#EXTINF:6',
      '#EXTINF:6',
      '#EXTINF:2',
    ]);
  const media = await db.media_assets.findUniqueOrThrow({
    where: { id },
    include: { media_variants: true },
  });
  expect(media).toMatchObject({ status: 'ready', width: 1280, height: 720, storage_key: keys.file('high') });
  expect(Math.round(Number(media.duration_ms) / 1000)).toBe(14);
  expect(media.media_variants.map((v) => v.kind).sort()).toEqual([
    'blur_light',
    'blur_medium',
    'blur_strong',
    'display',
    'thumbnail',
  ]);
  expect(files.has(storage_key)).toBe(false);
  expect(await convert(id)).toBe('obsolete');
  expect(readdirSync(tmpdir()).filter((name) => name.startsWith('aera-video-'))).toEqual([]);
}, 60_000);

it('nimmt kleine, hochkante und stumme Videos', async () => {
  const turned = ['-metadata:s:v:0', 'rotate=90'];
  const small = await upload(sample('klein.mp4', '426x240', 2, turned, false));
  expect(await convert(small.id)).toBe('ready');
  expect(files.has(videoKeys(small.id).file('low'))).toBe(false);
  expect(probe(small.id, 'high')).toHaveLength(1);
  const tall = await upload(sample('hoch.webm', '1200x2000', 1, ['-c:v', 'libvpx', '-c:a', 'libopus']));
  expect(await convert(tall.id)).toBe('ready');
  expect(probe(tall.id, 'high')[0]).toBe('h264,1080,1800');
  expect(probe(tall.id, 'low')[0]).toBe('h264,480,800');
}, 60_000);

it('lehnt ab, was kein Video ist, und liest keine fremden Adressen', async () => {
  const list = '#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:1/geheim.ts\n#EXT-X-ENDLIST\n';
  for (const body of [Buffer.from('kein Video'), Buffer.from(list)]) {
    const { id, storage_key } = await upload(body);
    expect(await convert(id)).toBe('failed');
    expect(await db.media_assets.findUnique({ where: { id } })).toMatchObject({
      status: 'failed',
      storage_key: null,
    });
    expect(files.has(storage_key)).toBe(false);
  }
});

it('prüft das Original vor dem Umwandeln und behält es bei einem Treffer', async () => {
  const { id, storage_key } = await upload(Buffer.from('verboten'));
  const asked: unknown[] = [];
  const scanners: Scanners = {
    virus: async () => (asked.push('virus'), { result: 'clean', labels: [] }),
    prohibited_content: async (_body, type, size) => {
      asked.push([type, size]);
      return { result: 'flagged', labels: ['csam'] };
    },
  };
  expect(await convert(id, undefined, scanners)).toBe('blocked');
  expect(asked).toEqual(['virus', ['video/quicktime', 8]]);
  expect(alarms).toEqual([id]);
  expect((await db.media_assets.findUniqueOrThrow({ where: { id } })).status).toBe('blocked');
  expect(files.has(storage_key)).toBe(true);
  expect(files.has(videoKeys(id).master)).toBe(false);
});

it('fragt bei fertigen Videos nur noch nach verbotenen Inhalten', async () => {
  const { id } = await upload(sample('frei.mp4', '320x240', 1));
  expect(await convert(id)).toBe('ready');
  await db.media_assets.updateMany({ where: { id: { not: id } }, data: { deleted_at: new Date() } });
  const asked: unknown[] = [];
  const clean = { result: 'clean' as const, labels: [] };
  const deps = { ...checks, db, storage };
  const virus = async () => clean;
  expect(await scanMissing({ ...deps, scanners: { virus } })).toBe(0);
  const prohibited_content: Scanners['prohibited_content'] = async (_body, type, size) => {
    asked.push([type, size]);
    return clean;
  };
  expect(await scanMissing({ ...deps, scanners: { prohibited_content } })).toBe(1);
  expect(asked).toEqual([['video/mp4', files.get(videoKeys(id).file('high'))!.length]]);
}, 60_000);

it('beginnt nach einem Abbruch von vorn, und geplante Beiträge warten darauf', async () => {
  const { id } = await upload(sample('lang.mp4', '640x360', 4));
  const post = await db.posts.create({
    data: {
      creator_id: owner.creator_id,
      type: 'video',
      title: 'Film',
      slug: 'film',
      status: 'scheduled',
      publish_at: new Date(Date.now() - 1000),
      post_media: { create: { media_id: id, position: 0, is_locked: false } },
    },
  });
  await expect(convert(id, AbortSignal.abort())).rejects.toThrow();
  expect(await db.media_assets.findUnique({ where: { id } })).toMatchObject({ status: 'processing' });
  expect(await publishDuePosts(db)).toBe(0);
  expect(await convert(id)).toBe('ready');
  expect(await publishDuePosts(db)).toBe(1);
  expect(await db.posts.findUnique({ where: { id: post.id } })).toMatchObject({ status: 'published' });
}, 60_000);
