import { storedLocale } from '@aera/core/translation';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { degrees, PDFDocument, type PDFImage, type PDFPage } from '@cantoo/pdf-lib';
import { rowJob } from '@aera/core/queues';
import type { Storage } from '@aera/core/storage';
import { markableType, showCode } from '@aera/core/watermark';
import type { Db } from '@aera/db';
import sharp from 'sharp';

const FONT = createRequire(import.meta.url).resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const MAX_PIXELS = 60_000_000;
const NAME_MAX = 40;

const TEXTS = {
  es: (name: string | null) => (name ? `Copia personal para ${name}` : 'Copia personal'),
  fr: (name: string | null) => (name ? `Exemplaire personnel de ${name}` : 'Exemplaire personnel'),
  it: (name: string | null) => (name ? `Copia personale di ${name}` : 'Copia personale'),
  nl: (name: string | null) => (name ? `Persoonlijke kopie voor ${name}` : 'Persoonlijke kopie'),
  pt: (name: string | null) => (name ? `Cópia pessoal de ${name}` : 'Cópia pessoal'),
  de: (name: string | null) => (name ? `Persönliche Kopie für ${name}` : 'Persönliche Kopie'),
  en: (name: string | null) => (name ? `Personal copy for ${name}` : 'Personal copy'),
};
export function markText(mark: { code: string; name: string | null; locale: string }) {
  const name = mark.name && [...mark.name].slice(0, NAME_MAX).join('');
  return `${TEXTS[storedLocale(mark.locale)](name)} · ${showCode(mark.code)}`;
}

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/** Die Zeile als Bild mit durchsichtigem Grund. So gelingt jede Schrift, auch in einem PDF. */
const line = (text: string, color: string, dpi: number) =>
  sharp({
    text: {
      text: `<span foreground="${color}">${escape(text)}</span>`,
      font: 'DejaVu Sans 10',
      fontfile: FONT,
      dpi,
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });

/** Weisse Zeile auf dunklem Streifen, unten rechts: auf jedem Bild lesbar, ohne das Motiv zu stören. */
export async function markImage(original: Buffer, text: string) {
  const image = sharp(original, { limitInputPixels: MAX_PIXELS }).rotate();
  const { format, width: w, height: h, orientation = 1 } = await image.metadata();
  // Seitlich aufgenommene Fotos dreht erst `rotate`; die Angaben gelten noch für vorher.
  const [width, height] = orientation >= 5 ? [h, w] : [w, h];
  const size = Math.max(10, Math.round(Math.min(width, height) * 0.02));
  let row = await line(text, '#ffffff', Math.round((72 * size) / 10));
  const pad = Math.round(size * 0.6);
  const room = Math.max(1, width - 2 * pad);
  if (row.info.width > room) {
    row = await sharp(row.data).resize({ width: room }).png().toBuffer({ resolveWithObject: true });
  }
  const strip = await sharp({
    create: {
      width: Math.min(width, row.info.width + 2 * pad),
      height: Math.min(height, row.info.height + 2 * pad),
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0.5 },
    },
  })
    .composite([{ input: row.data }])
    .png()
    .toBuffer();
  const drawn = image
    .composite([{ input: strip, gravity: 'southeast' }])
    .keepIccProfile()
    .withExifMerge({ IFD0: { Copyright: text } });
  if (format === 'jpeg') return drawn.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer();
  if (format === 'png') return drawn.png().toBuffer();
  if (format === 'webp') return drawn.webp({ quality: 95 }).toBuffer();
  throw new Error(`Format ${format} trägt kein Wasserzeichen`);
}

const LINE_POINTS = 8;
const MARGIN = 10;
/** Unten in der Mitte, so wie die Seite angezeigt wird: Gedrehte Seiten haben ihre Unterkante anderswo. */
function drawOn(page: PDFPage, image: PDFImage) {
  const box = page.getCropBox();
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const across = angle % 180 ? box.height : box.width;
  const width = Math.min(across - 2 * MARGIN, (LINE_POINTS * image.width) / image.height);
  if (width <= 0) return;
  const height = (width * image.height) / image.width;
  const start = (across - width) / 2;
  const [x, y] = {
    0: [box.x + start, box.y + MARGIN],
    90: [box.x + box.width - MARGIN, box.y + start],
    180: [box.x + box.width - start, box.y + box.height - MARGIN],
    270: [box.x + MARGIN, box.y + box.height - start],
  }[angle] ?? [box.x + start, box.y + MARGIN];
  page.drawImage(image, { x, y, width, height, rotate: degrees(angle) });
}

export async function markPdf(original: Buffer, text: string) {
  const pdf = await PDFDocument.load(original, { updateMetadata: false });
  const image = await pdf.embedPng((await line(text, '#6b7280', 288)).data);
  for (const page of pdf.getPages()) drawOn(page, image);
  pdf.setSubject(text);
  return Buffer.from(await pdf.save());
}

interface Deps {
  db: Db;
  storage: Storage;
}

/** Zeichnet die Kopie einer Datei für eine Person (I-10) und legt sie für einen Tag bereit. */
export async function markDownload({ db, storage }: Deps, data: unknown) {
  const { id } = rowJob.parse(data);
  const mark = await db.download_marks.findUnique({
    where: { id },
    include: { media_assets: true, users: true },
  });
  if (!mark) return;
  const media = mark.media_assets;
  if (!media.storage_key || media.status !== 'ready') return;
  const type = markableType({ file_name: media.file_name, size_bytes: Number(media.size_bytes) });
  if (!type) return;
  const text = markText({ code: mark.code, name: mark.users.display_name, locale: mark.users.locale });
  const original = await storage.get(media.storage_key);
  const copy = await (type === 'application/pdf' ? markPdf : markImage)(original, text);
  const storage_key = `copies/${media.id}/${randomUUID()}`;
  await storage.put(storage_key, copy, type);
  await db.download_marks.update({
    where: { id },
    data: { storage_key, prepared_at: new Date(), failed_at: null },
  });
  if (mark.storage_key) await storage.remove([mark.storage_key]);
}

/** Etwa bei einem verschlüsselten oder beschädigten PDF. Dann gibt es das Original. */
export const giveUpMark = (db: Db, data: unknown) =>
  db.download_marks.updateMany({ where: { id: rowJob.parse(data).id }, data: { failed_at: new Date() } });
