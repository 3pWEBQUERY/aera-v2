import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryStorage } from '@aera/core/testing';
import { videoKeys, type Conversion } from '@aera/core/video';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { preparedNotices } from '@aera/db/inbox';
import { scanMissing, type ScanDeps } from '../src/scan';
import type { Scanners } from '../src/scanners';
import { publishDuePosts } from '../src/scheduled-posts';
import type { Mail } from '../src/mailer';
import { makeClip, processVideo, type Original } from '../src/video';
import { sendVideoFailedEmail, sendVideoLimitEmail } from '../src/video-email';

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
async function upload(body: Buffer, data: object = {}) {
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
      ...data,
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

it('prüft Videos in Nachrichten nur auf Viren, auch jene von Fans', async () => {
  const { id } = await upload(Buffer.from('befallen'), { purpose: 'message', creator_id: null });
  const never = async () => expect.unreachable('Private Nachrichten gehen nicht an Shield');
  const virus: Scanners['virus'] = async () => ({ result: 'flagged', labels: ['Eicar'] });
  expect(await convert(id, undefined, { virus, prohibited_content: never })).toBe('blocked');
  expect(await db.moderation_actions.count({ where: { target_id: id, creator_id: null } })).toBe(1);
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

it('macht ein langes Video nach einem Abbruch dort fertig, wo es war', async () => {
  // Alle 60 Sekunden blitzt das Bild zugleich mit einem Ton auf.
  const file = join(folder, 'lang.mp4');
  const flash = 'lt(mod(t,60),0.5)';
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:s=1024x600:r=30000/1001:d=250'],
    ...['-f', 'lavfi', '-i', `aevalsrc='if(${flash},sin(2764*t),0)':s=48000:d=250`],
    ...['-vf', `drawbox=color=white:t=fill:enable='${flash}'`, '-c:a', 'aac'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '100', '-pix_fmt', 'yuv420p', file],
  ]);
  const { id, storage_key } = await upload(readFileSync(file));
  const stop = new AbortController();
  const states: Conversion[] = [];
  /** Wie viele Teile vor jedem Aufruf fertig waren. */
  const looked: number[] = [];
  const saved = () => [...files.keys()].filter((key) => key.startsWith(`videos/${id}/teile/`));
  const slow = {
    ...storage,
    putStream: async (...args: Parameters<typeof storage.putStream>) => {
      if (saved().length === 2) stop.abort();
      stop.signal.throwIfAborted();
      await storage.putStream(...args);
    },
  };
  const tools = {
    ...{ ...checks, db, threads: 2 },
    showProgress: async (_: string, state: Conversion) => states.push(state),
    first: async (media: string, original: Original) => {
      expect(media).toBe(id);
      expect(original.duration_ms).toBeCloseTo(250_000, -3);
      expect(readFileSync(original.file).length).toBe(files.get(storage_key)!.length);
      looked.push(saved().length);
    },
  };
  await expect(processVideo({ ...tools, storage: slow, signal: stop.signal }, { id })).rejects.toThrow();
  expect(saved()).toHaveLength(2);
  expect(looked).toEqual([0, 2]);
  const before = files.get(saved()[0]!);

  states.length = 0;
  let written = 0;
  const counting = {
    ...storage,
    putStream: async (...args: Parameters<typeof storage.putStream>) => {
      if (args[0].includes('/teile/')) written++;
      else expect(files.get(saved()[0]!)).toBe(before);
      await storage.putStream(...args);
    },
  };
  expect(await processVideo({ ...tools, storage: counting }, { id })).toBe('ready');
  expect(written).toBe(2);
  expect(states.every(({ percent }) => percent === 0 || percent >= 48)).toBe(true);
  expect(saved()).toEqual([]);
  expect(files.has(storage_key)).toBe(false);

  for (const name of ['high', 'low'] as const) {
    const playlist = String(files.get(videoKeys(id).playlist(name)));
    const lengths = [...playlist.matchAll(/#EXTINF:([\d.]+)/g)].map(([, length]) => Number(length));
    expect(lengths).toHaveLength(42);
    expect(lengths.slice(0, -1).every((length) => Math.abs(length - 6) < 0.05)).toBe(true);
  }
  const result = join(folder, 'fertig.mp4');
  writeFileSync(result, files.get(videoKeys(id).file('high'))!);
  // Bild und Ton bleiben zusammen, auch über die Grenzen der Teile hinweg.
  const args = ['-vf', 'blackdetect=d=1', '-af', 'silencedetect=d=1', '-f', 'null', '-'];
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', result, ...args], { encoding: 'utf8' });
  const ends = (name: string) =>
    [...stderr.matchAll(new RegExp(`${name}_end: ?([\\d.]+)`, 'g'))].map(([, at]) => Number(at));
  const [picture, noise] = [ends('black'), ends('silence')];
  for (const [i, at] of [60, 120, 180, 240].entries()) {
    expect(Math.abs(picture[i]! - at)).toBeLessThan(0.05);
    expect(Math.abs(noise[i]! - at)).toBeLessThan(0.05);
  }
}, 240_000);

it('nimmt von Fans nur kurze Videos an', async () => {
  const fan = { creator_id: null, purpose: 'message' };
  const long = await upload(sample('lang.mp4', '64x48', 185, ['-r', '1'], false), fan);
  expect(await convert(long.id)).toBe('failed');
  const short = await upload(sample('kurz.mp4', '64x48', 2, [], false), fan);
  expect(await convert(short.id)).toBe('ready');
  expect(files.has(`images/${short.id}/blur_medium.webp`)).toBe(true);
});

it('schneidet den freien Ausschnitt so kurz wie gewünscht', async () => {
  const { id } = await upload(sample('ausschnitt.mp4', '640x360', 14));
  // Erst während des Umwandelns gewählt: Der Ausschnitt entsteht trotzdem gleich mit.
  const late = {
    ...storage,
    getStream: async (...args: Parameters<typeof storage.getStream>) => {
      await db.media_assets.update({ where: { id }, data: { preview_seconds: 7 } });
      return storage.getStream(...args);
    },
  };
  expect(await processVideo({ ...checks, db, storage: late, threads: 2 }, { id })).toBe('ready');
  const length = async (seconds: number) => {
    const clip = await db.media_variants.findFirstOrThrow({ where: { media_id: id, kind: 'preview_clip' } });
    expect(clip.storage_key).toBe(`videos/${id}/clip-${seconds}.mp4`);
    const file = join(folder, 'clip.mp4');
    writeFileSync(file, files.get(clip.storage_key)!);
    const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file];
    return Number(execFileSync('ffprobe', args));
  };
  expect(await length(7)).toBeCloseTo(7, 0);
  await db.media_assets.update({ where: { id }, data: { preview_seconds: 2 } });
  expect(await makeClip({ db, storage, threads: 2 }, { id })).toBe('ready');
  expect(await length(2)).toBeCloseTo(2, 0);
  await db.media_assets.update({ where: { id }, data: { preview_seconds: null } });
  expect(await makeClip({ db, storage, threads: 2 }, { id })).toBe('obsolete');
}, 60_000);

it('schreibt dem Creator zur Grenze und zu einem Video, das sich nicht umwandeln lässt', async () => {
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => {
      sent.push(mail);
      return `video-${sent.length}`;
    },
  };
  await sendVideoLimitEmail(deps, { id: owner.creator_id, percent: 80 });
  expect(sent[0]!.text).toMatch(/80 Prozent der 5.000 freien Minuten/);
  expect(sent[0]!.text).toContain('https://aera.example/studio/einstellungen#settings-videos');

  const { id } = await upload(Buffer.from('kein Video'));
  await convert(id);
  // In keinem Beitrag: Dann steht die Meldung schon im Editor.
  expect(await sendVideoFailedEmail(deps, { id })).toBe('obsolete');
  await db.posts.create({
    data: {
      creator_id: owner.creator_id,
      type: 'video',
      title: 'Kaputt',
      slug: 'kaputt',
      post_media: { create: { media_id: id, position: 0, is_locked: false } },
    },
  });
  expect(await sendVideoFailedEmail(deps, { id })).toBe('sent');
  expect(sent[1]!.text).toContain('«film.mov»');

  // Wartet eine Nachricht darauf, führt die E-Mail ins Gespräch.
  const fan = await db.users.create({ data: { email: 'fan@example.com' } });
  const talk = await db.conversations.create({ data: { creator_id: owner.creator_id, user_id: fan.id } });
  await db.messages.create({
    data: {
      creator_id: owner.creator_id,
      conversation_id: talk.id,
      sender_user_id: owner.uploaded_by,
      from_creator: true,
      status: 'preparing',
      message_attachments: { create: { media_id: id, position: 0 } },
    },
  });
  expect(await sendVideoFailedEmail(deps, { id })).toBe('sent');
  expect(sent[2]!.text).toContain(`/studio/postfach/${talk.id}`);
  expect(await preparedNotices(db, id)).toMatchObject([{ users: [owner.uploaded_by] }]);
});

it('gibt ein langes Video ab und meldet beim Umwandeln den Stand', async () => {
  const { id } = await upload(sample('stand.mp4', '320x180', 8));
  const seen: Conversion[] = [];
  const deferred: string[] = [];
  const asked: string[] = [];
  const scanners: Scanners = { virus: async () => (asked.push('virus'), { result: 'clean', labels: [] }) };
  const defer = async (id: string) => deferred.push(id);
  const tools = { ...checks, scanners, db, storage, threads: 2, defer };
  const showProgress = async (_: string, conversion: Conversion) => seen.push(conversion);
  expect(await processVideo({ ...tools, showProgress }, { id })).toBe('ready');
  expect(deferred).toEqual([]);
  expect(seen[0]).toEqual({ state: 'running', percent: 0, seconds_left: null });

  // Ein Bild pro Sekunde hält die Datei klein, die Länge zählt trotzdem.
  const long = await upload(sample('film.mp4', '320x180', 320, ['-r', '1'], false));
  expect(await processVideo(tools, { id: long.id })).toBe('deferred');
  expect(deferred).toEqual([long.id]);
  // Kurze wie lange sind geprüft, bevor sie umgewandelt oder abgegeben werden.
  expect(asked).toEqual(['virus', 'virus']);
  expect(await db.media_assets.findUnique({ where: { id: long.id } })).toMatchObject({
    status: 'processing',
  });
}, 60_000);

it('rechnet HDR in normale Farben um, auch ohne vollständige Angaben', async () => {
  const hlg = 'setparams=color_trc=arib-std-b67:colorspace=bt2020nc';
  for (const [name, colors] of [
    ['hdr.mp4', `${hlg}:color_primaries=bt2020`],
    ['hdr-lücke.mp4', hlg],
  ] as const) {
    const source = ['-vf', colors, '-color_trc', 'arib-std-b67', '-pix_fmt', 'yuv420p10le'];
    const { id } = await upload(sample(name, '1920x1080', 1, source));
    expect(await convert(id)).toBe('ready');
    const file = join(folder, 'sdr.mp4');
    writeFileSync(file, files.get(videoKeys(id).file('high'))!);
    const args = ['-v', 'error', '-select_streams', 'v', '-of', 'csv=p=0'];
    const shown = execFileSync('ffprobe', [...args, '-show_entries', 'stream=pix_fmt,color_transfer', file]);
    expect(String(shown).trim()).toBe('yuv420p,bt709');
  }
}, 60_000);
