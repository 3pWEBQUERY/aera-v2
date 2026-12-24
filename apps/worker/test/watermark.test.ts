import { randomUUID } from 'node:crypto';
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { giveUpMark, markDownload, markImage, markPdf, markText } from '../src/watermark';

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#cc8844' } });
const TEXT = markText({ code: 'ABCD1234', name: 'Zoë <Müller> & Ко', locale: 'de' });
/** Mittlere Helligkeit eines Ausschnitts. */
const mean = async (image: Buffer, left: number, top: number, width: number, height: number) =>
  (await sharp(await sharp(image).extract({ left, top, width, height }).toBuffer()).stats()).channels[0]!
    .mean;

it('nennt Name und Code', () => {
  expect(TEXT).toBe('Persönliche Kopie für Zoë <Müller> & Ко · ABCD-1234');
  expect(markText({ code: 'ABCD1234', name: null, locale: 'en' })).toBe('Personal copy · ABCD-1234');
  expect(markText({ code: 'ABCD1234', name: 'x'.repeat(500), locale: 'en' }).length).toBeLessThan(80);
});

it('zeichnet Bilder unten rechts und behält Format und Grösse', async () => {
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    const drawn = await markImage(await photo(1200, 800).toFormat(format).toBuffer(), TEXT);
    expect(await sharp(drawn).metadata()).toMatchObject({ format, width: 1200, height: 800 });
    expect(await mean(drawn, 0, 0, 400, 400)).toBeCloseTo(204, -1);
    expect(await mean(drawn, 1100, 780, 100, 20)).toBeLessThan(190);
  }
  // Hochkant aufgenommen: Die Angabe zur Drehung verschwindet, das Bild steht richtig.
  const turned = await photo(1200, 800).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const upright = await sharp(await markImage(turned, TEXT)).metadata();
  expect(upright).toMatchObject({ width: 800, height: 1200 });
  expect(upright.orientation ?? 1).toBe(1);
  // Auch ein winziges Bild scheitert nicht.
  for (const [w, h] of [
    [40, 30],
    [3, 900],
    [1, 1],
  ] as const) {
    const tiny = await markImage(await photo(w, h).png().toBuffer(), TEXT);
    expect(await sharp(tiny).metadata()).toMatchObject({ width: w, height: h });
  }
});

it('zeichnet jede Seite eines PDF, auch gedrehte', async () => {
  const pdf = await PDFDocument.create();
  for (const angle of [0, 90, 180, 270]) pdf.addPage([400, 600]).setRotation(degrees(angle));
  const original = Buffer.from(await pdf.save());
  const drawn = await PDFDocument.load(await markPdf(original, TEXT), { updateMetadata: false });
  expect(drawn.getPageCount()).toBe(4);
  expect(drawn.getSubject()).toBe(TEXT);
  for (const page of drawn.getPages()) expect(page.node.Resources()!.toString()).toContain('/XObject');
  await expect(markPdf(Buffer.from('%PDF-1.4 kaputt'), TEXT)).rejects.toThrow();
});

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('legt die Kopie bereit, ersetzt die alte und lässt das Original in Ruhe', async () => {
  const { files, storage } = createMemoryStorage();
  const mira = await db.users.create({ data: { email: 'mira@example.com' } });
  const lea = await db.users.create({ data: { email: 'lea@example.com', display_name: 'Lea' } });
  const creator = await db.creators.create({
    data: { owner_user_id: mira.id, handle: 'mira', name: 'Mira Vale' },
  });
  const original = await photo(600, 400).png().toBuffer();
  files.set('files/druck', original);
  const media = await db.media_assets.create({
    data: {
      creator_id: creator.id,
      uploaded_by: mira.id,
      kind: 'file',
      purpose: 'content',
      status: 'ready',
      storage_key: 'files/druck',
      file_name: 'Druck.png',
      mime_type: 'image/png',
      size_bytes: original.length,
    },
  });
  const { id } = await db.download_marks.create({
    data: { code: 'ABCD1234', creator_id: creator.id, media_id: media.id, user_id: lea.id },
  });
  await markDownload({ db, storage }, { id });
  const first = await db.download_marks.findUniqueOrThrow({ where: { id } });
  expect(first.prepared_at).not.toBeNull();
  const copy = files.get(first.storage_key!)!;
  expect((await sharp(copy).metadata()).exif!.toString('latin1')).toContain('ABCD-1234');
  expect(copy.toString('latin1')).not.toContain('lea@example.com');
  expect(files.get('files/druck')).toBe(original);

  await markDownload({ db, storage }, { id });
  const second = await db.download_marks.findUniqueOrThrow({ where: { id } });
  expect([...files.keys()].sort()).toEqual([second.storage_key, 'files/druck'].sort());

  files.set('files/druck', Buffer.from('kein Bild'));
  await expect(markDownload({ db, storage }, { id })).rejects.toThrow();
  await giveUpMark(db, { id });
  expect((await db.download_marks.findUniqueOrThrow({ where: { id } })).failed_at).not.toBeNull();
  await markDownload({ db, storage }, { id: randomUUID() });
});
