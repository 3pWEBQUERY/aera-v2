import { randomUUID } from 'node:crypto';
import { createServer as createHttpServer, type IncomingHttpHeaders } from 'node:http';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processImage } from '../src/image';
import type { Mail } from '../src/mailer';
import { sendModerationEmail } from '../src/moderation-email';
import { processFile, scanMissing, type ScanDeps } from '../src/scan';
import { sendScanAlarm } from '../src/scan-alarm';
import { ScannerUnavailable, scanWithClamd, scanWithShield, type Finding } from '../src/scanners';

const servers: { close(): unknown }[] = [];
afterAll(() => servers.forEach((server) => server.close()));
async function listen<T extends Server>(server: T) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

describe('clamd', () => {
  /** Spricht wie clamd: liest den Befehl und die Stücke bis zur Null und antwortet dann. */
  const clamd = (limit = Infinity) =>
    createServer((socket) => {
      let data = Buffer.alloc(0);
      socket.on('error', () => {});
      socket.on('data', (part) => {
        data = Buffer.concat([data, part]);
        const command = 'zINSTREAM\0';
        if (data.length < command.length) return;
        const chunks: Buffer[] = [];
        for (let at = command.length; at + 4 <= data.length;) {
          const length = data.readUInt32BE(at);
          if (length === 0) {
            const body = Buffer.concat(chunks).toString();
            return socket.end(
              body.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0',
            );
          }
          if (at + 4 + length > data.length) break;
          chunks.push(data.subarray(at + 4, at + 4 + length));
          at += 4 + length;
        }
        if (data.length > limit) {
          // clamd sendet genau eine Antwort, auch wenn noch Daten unterwegs sind.
          socket.removeAllListeners('data');
          socket.end('INSTREAM size limit exceeded. ERROR\0');
        }
      });
    });

  it('erkennt saubere und befallene Dateien', async () => {
    const port = await listen(clamd());
    const scan = (...parts: string[]) =>
      scanWithClamd('127.0.0.1', port, Readable.from(parts.map((part) => Buffer.from(part))));
    expect(await scan('Noten', '', ' für dich')).toEqual({ result: 'clean', labels: [] });
    expect(await scan('EIC', 'AR')).toEqual({ result: 'flagged', labels: ['Eicar-Test-Signature'] });
  });

  it('beendet den Upload bei einer frühen Antwort, auch wenn clamd die Verbindung offen hält', async () => {
    const port = await listen(
      createServer((socket) => {
        socket.on('error', () => {});
        socket.once('data', () => socket.write('INSTREAM size limit exceeded. ERROR\0'));
      }),
    );
    let chunks = 0;
    const source = Readable.from(
      (function* () {
        while (chunks < 200) {
          chunks++;
          yield Buffer.alloc(64 * 1024);
        }
      })(),
    );
    expect(await scanWithClamd('127.0.0.1', port, source)).toEqual({
      result: 'error',
      labels: ['INSTREAM size limit exceeded. ERROR'],
    });
    expect(chunks).toBeLessThan(200);
  });

  it('unterscheidet eine zu grosse Datei von einem Dienst, der nicht läuft', async () => {
    const port = await listen(clamd(1000));
    const large = Readable.from(Array.from({ length: 200 }, () => Buffer.alloc(64 * 1024)));
    expect(await scanWithClamd('127.0.0.1', port, large)).toEqual({
      result: 'error',
      labels: ['INSTREAM size limit exceeded. ERROR'],
    });
    const silent = await listen(createServer((socket) => socket.destroy()));
    for (const down of [silent, 1]) {
      await expect(scanWithClamd('127.0.0.1', down, Readable.from([Buffer.from('a')]))).rejects.toThrow(
        ScannerUnavailable,
      );
    }
  });
});

it('fragt Shield mit Anmeldung, Art und Inhalt der Datei', async () => {
  const seen: { url?: string; headers: IncomingHttpHeaders; body: string }[] = [];
  let answer: [number, object] = [200, {}];
  const port = await listen(
    createHttpServer(async (request, response) => {
      seen.push({ url: request.url, headers: request.headers, body: (await buffer(request)).toString() });
      response.writeHead(answer[0], { 'content-type': 'application/json' }).end(JSON.stringify(answer[1]));
    }),
  );
  const access = { url: `http://127.0.0.1:${port}/`, username: 'aera', password: 'geheim' };
  const scan = () => scanWithShield(access, Readable.from([Buffer.from('bild')]), 'image/jpeg', 4);

  answer = [200, { classification: 'no-known-match', match_type: null, near_match_details: [] }];
  expect(await scan()).toEqual({ result: 'clean', labels: [] });
  expect(seen[0]).toMatchObject({
    url: '/v1/media/',
    body: 'bild',
    headers: {
      authorization: `Basic ${Buffer.from('aera:geheim').toString('base64')}`,
      'content-type': 'image/jpeg',
      'content-length': '4',
    },
  });
  answer = [200, { classification: 'csam', match_type: 'near' }];
  expect(await scan()).toEqual({ result: 'flagged', labels: ['csam', 'near'] });
  answer = [200, { classification: 'neue-art' }];
  expect(await scan()).toMatchObject({ result: 'flagged' });
  answer = [415, { detail: 'unsupported' }];
  expect(await scan()).toEqual({ result: 'error', labels: ['Shield 415'] });
  for (const status of [307, 401, 429, 503]) {
    answer = [status, {}];
    await expect(scan()).rejects.toThrow(ScannerUnavailable);
  }
  const nowhere = { ...access, url: 'http://127.0.0.1:1/' };
  await expect(scanWithShield(nowhere, Readable.from([Buffer.from('a')]), 'image/png', 1)).rejects.toThrow(
    ScannerUnavailable,
  );
});

describe('Uploads', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let db: Db;
  let creatorId: string;
  let userId: string;
  const { files, storage } = createMemoryStorage();
  const sent: Mail[] = [];
  const jobs: [string, string][] = [];
  const reports: unknown[] = [];
  let virus: Finding | Error;
  let shield: Finding | Error;
  const asked: string[] = [];
  const reply = (kind: string, finding: Finding | Error) => {
    asked.push(kind);
    if (finding instanceof Error) throw finding;
    return finding;
  };
  let deps: ScanDeps;
  const mail = {
    sendMail: async (m: Mail) => (sent.push(m), randomUUID()),
    webOrigin: 'https://aera.example',
  };
  const clean: Finding = { result: 'clean', labels: [] };

  beforeAll(async () => {
    database = await createTestDatabase();
    db = createDb(database.url);
    ({ id: userId } = await db.users.create({ data: { email: 'lea@example.com' } }));
    ({ id: creatorId } = await db.creators.create({
      data: { owner_user_id: userId, handle: 'lea', name: 'Lea' },
    }));
    await db.users.create({
      data: {
        email: 'admin@example.com',
        platform_roles_platform_roles_user_idTousers: { create: { role: 'admin' } },
      },
    });
  }, 60_000);
  afterAll(async () => {
    await db?.$disconnect();
    await database?.drop();
  });
  beforeEach(async () => {
    for (const list of [sent, jobs, reports, asked]) list.length = 0;
    virus = clean;
    shield = clean;
    deps = {
      db,
      storage,
      scanners: {
        virus: async () => reply('virus', virus),
        prohibited_content: async (_body, type) => reply(type, shield),
      },
      sendModeration: async ({ id }) => jobs.push(['moderation', id]),
      sendAlarm: async ({ id }) => jobs.push(['alarm', id]),
      report: (err) => reports.push(err),
    };
    await db.media_assets.updateMany({ data: { deleted_at: new Date() } });
  });

  async function upload(file_name: string, data: { kind?: string; purpose?: string; status?: string } = {}) {
    const storage_key = `uploads/${randomUUID()}`;
    const image = { width: 40, height: 30, channels: 3 as const, background: '#3057ee' };
    const body = data.kind === 'image' ? await sharp({ create: image }).png().toBuffer() : Buffer.from('abc');
    files.set(storage_key, body);
    const media = await db.media_assets.create({
      data: {
        creator_id: creatorId,
        uploaded_by: userId,
        kind: 'file',
        purpose: 'content',
        status: 'processing',
        mime_type: 'application/octet-stream',
        ...data,
        file_name,
        storage_key,
        size_bytes: body.length,
      },
    });
    return { id: media.id, storage_key };
  }
  const read = (id: string) =>
    db.media_assets.findUniqueOrThrow({ where: { id }, include: { content_scans: true } });

  it('gibt eine Datei erst nach der Prüfung frei und fragt Shield nur bei Bild und Video', async () => {
    const { id } = await upload('Noten.pdf');
    expect(await processFile(deps, { id })).toBe('ready');
    expect(asked).toEqual(['virus']);
    expect(await read(id)).toMatchObject({
      status: 'ready',
      content_scans: [{ kind: 'virus', result: 'clean' }],
    });
    expect(await processFile(deps, { id })).toBe('obsolete');
    await processFile(deps, await upload('Clip.MP4'));
    expect(asked).toEqual(['virus', 'virus', 'video/mp4']);
    asked.length = 0;
    await processFile(deps, await upload('privat.png', { purpose: 'message' }));
    expect(asked).toEqual(['virus']);
  });

  it('kopiert eine geprüfte Datei für einen Gast-Beitrag samt Fassungen, aber nichts Gesperrtes', async () => {
    const source = await upload('film.mp4', { kind: 'video', status: 'ready' });
    const from = `videos/${source.id}`;
    const put = (key: string, body: string) => files.set(key, Buffer.from(body));
    for (const name of ['high.mp4', 'high.m3u8', 'master.m3u8', 'captions-1.vtt'])
      put(`${from}/${name}`, name);
    put(`images/${source.id}/display.webp`, 'bild');
    const parts = (id: string) => ({
      media_variants: {
        create: { kind: 'display', storage_key: `images/${id}/display.webp`, mime_type: 'image/webp' },
      },
      media_captions: {
        create: { language: 'de', label: 'Deutsch', storage_key: `videos/${id}/captions-1.vtt` },
      },
    });
    await db.media_assets.update({
      where: { id: source.id },
      data: { storage_key: `${from}/high.mp4`, ...parts(source.id) },
    });
    const copy = async () => {
      const id = randomUUID();
      await db.media_assets.create({
        data: {
          id,
          creator_id: creatorId,
          uploaded_by: userId,
          kind: 'video',
          purpose: 'content',
          status: 'processing',
          mime_type: 'video/mp4',
          file_name: 'film.mp4',
          size_bytes: 3,
          storage_key: `videos/${id}/high.mp4`,
          copied_from: source.id,
          ...parts(id),
        },
      });
      return id;
    };
    const id = await copy();
    expect(await processFile(deps, { id })).toBe('ready');
    expect((await read(id)).status).toBe('ready');
    expect([...files.keys()].filter((key) => key.includes(id)).sort()).toEqual([
      `images/${id}/display.webp`,
      `videos/${id}/captions-1.vtt`,
      `videos/${id}/high.m3u8`,
      `videos/${id}/high.mp4`,
      `videos/${id}/master.m3u8`,
    ]);
    expect(files.get(`videos/${id}/high.mp4`)?.toString()).toBe('high.mp4');
    // Das Original ist schon geprüft, eine Kopie braucht keinen Virenscan.
    expect(asked).toEqual([]);

    const late = await copy();
    await db.media_assets.update({ where: { id: source.id }, data: { status: 'blocked' } });
    expect(await processFile(deps, { id: late })).toBe('failed');
    expect([...files.keys()].filter((key) => key.includes(late))).toEqual([]);
  });

  it('sperrt eine Datei mit Virus und sagt es dem Creator', async () => {
    virus = { result: 'flagged', labels: ['Eicar'] };
    const { id } = await upload('heft.zip', { purpose: 'product' });
    expect(await processFile(deps, { id })).toBe('blocked');
    expect((await read(id)).status).toBe('blocked');
    const action = await db.moderation_actions.findFirstOrThrow({ where: { target_id: id } });
    expect(action).toMatchObject({
      action: 'block_content',
      created_by: null,
      previous_status: 'processing',
      creator_id: creatorId,
    });
    expect(jobs).toEqual([['moderation', action.id]]);
    expect(await db.audit_log.findFirst({ where: { target_id: id } })).toMatchObject({
      actor_kind: 'system',
      action: 'scan.hit',
      details: { scan: 'virus', labels: ['Eicar'] },
    });
    expect(await sendModerationEmail({ db, ...mail }, { id: action.id })).toBe('sent');
    expect(sent[0]).toMatchObject({ to: 'lea@example.com', text: expect.stringContaining('Schadprogramm') });
  });

  it('meldet einen Treffer von Shield nur den Admins und behält das Original', async () => {
    shield = { result: 'flagged', labels: ['csam', 'exact'] };
    const { id, storage_key } = await upload('bild.png', { kind: 'image' });
    expect(await processImage(deps, { id })).toBe('blocked');
    expect(asked).toEqual(['virus', 'image/png']);
    expect(files.has(storage_key)).toBe(true);
    expect(files.has(`images/${id}/display.webp`)).toBe(false);
    expect(jobs).toEqual([['alarm', id]]);
    expect(await sendScanAlarm({ db, ...mail }, { id })).toBe(1);
    expect(sent.map((m) => m.to)).toEqual(['admin@example.com']);
    expect(sent[0]!.text).toContain('https://aera.example/admin/uploads?stand=gesperrt');
    expect(sent[0]!.text).not.toContain('bild.png');
  });

  it('hält bei einer Störung niemanden auf und holt die Prüfung nach', async () => {
    virus = new ScannerUnavailable('weg');
    const { id } = await upload('lied.mp3', { kind: 'audio' });
    await upload('noch-eins.pdf', { status: 'ready' });
    expect(await processFile(deps, { id })).toBe('ready');
    expect((await read(id)).content_scans).toEqual([]);
    asked.length = 0;
    // Ist der Dienst noch weg, fragt der Durchlauf nur einmal.
    await scanMissing(deps);
    expect(asked).toEqual(['virus']);
    expect(reports).toHaveLength(2);
    virus = { result: 'flagged', labels: ['Eicar'] };
    expect(await scanMissing(deps)).toBe(2);
    expect((await read(id)).status).toBe('blocked');
    expect(await scanMissing(deps)).toBe(0);
  });

  it('prüft ältere Bilder über ihre Fassung für die Seite und fragt nach einem Fehler nicht nochmals', async () => {
    const { id } = await upload('alt.png', { kind: 'image' });
    expect(await processImage({ ...deps, scanners: {} }, { id })).toBe('ready');
    shield = { result: 'error', labels: ['Shield 415'] };
    expect(await scanMissing(deps)).toBe(1);
    expect(asked).toEqual(['virus', 'image/jpeg']);
    expect(await read(id)).toMatchObject({ status: 'ready' });
    expect(await scanMissing(deps)).toBe(0);
    expect(await scanMissing({ ...deps, scanners: {} })).toBe(0);
  });

  it('lässt eine Sperre von Hand, wie sie ist', async () => {
    const { id } = await upload('doppelt.pdf');
    virus = { result: 'flagged', labels: ['Eicar'] };
    const scanners = {
      virus: async () => {
        await db.media_assets.update({ where: { id }, data: { status: 'blocked' } });
        return reply('virus', virus);
      },
    };
    expect(await processFile({ ...deps, scanners }, { id })).toBe('blocked');
    expect(await db.moderation_actions.count({ where: { target_id: id } })).toBe(0);
    expect(jobs).toEqual([]);
  });
});
