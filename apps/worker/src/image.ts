import { PACK_IMAGE_SIZE } from '@aera/core/avatar-packs';
import { rowJob } from '@aera/core/queues';
import sharp from 'sharp';
import { scanMedia, type ScanDeps } from './scan';

const VARIANTS = [
  { kind: 'thumbnail', size: 256 },
  { kind: 'display', size: 1600 },
] as const;
/** Fassungen für Gesperrtes. Sie sind so klein, dass sich das Bild daraus nicht wiederherstellen lässt (M-3). */
const BLURRED = [
  { kind: 'blur_light', size: 32 },
  { kind: 'blur_medium', size: 16 },
  { kind: 'blur_strong', size: 8 },
] as const;
/** Ein Profilbild steht überall klein. */
const AVATAR_SIZE = PACK_IMAGE_SIZE;
const MAX_PIXELS = 60_000_000;
const FORMATS = ['jpeg', 'png', 'webp'];

/** Die Fassungen für die Seite. Sie entstehen neu aus den Bildpunkten und enthalten keine Angaben der Kamera. */
export async function imageFiles(id: string, original: Buffer, purpose: string) {
  // Der Typ zählt nach dem Inhalt der Datei, nicht nach der Angabe des Browsers.
  const { format } = await sharp(original, { limitInputPixels: MAX_PIXELS }).metadata();
  if (!FORMATS.includes(format)) throw new Error(`Format ${format} ist nicht erlaubt`);
  const files = [];
  for (const { kind, size: full } of VARIANTS) {
    const size = ['avatar', 'avatar_pack'].includes(purpose) ? Math.min(full, AVATAR_SIZE) : full;
    const { data: body, info } = await sharp(original, { limitInputPixels: MAX_PIXELS })
      .rotate()
      // Avatare stehen im Kreis: Von einem länglichen Bild bleibt die Mitte.
      .resize(size, size, {
        fit: purpose === 'avatar_pack' ? 'cover' : 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    files.push({
      kind,
      key: `images/${id}/${kind}.webp`,
      body,
      type: 'image/webp',
      width: info.width,
      height: info.height,
    });
  }
  if (purpose === 'public_image') {
    // JPEG in 1200 × 630, weil nicht jedes soziale Netzwerk WebP als Vorschaubild annimmt (S-6).
    const { data: body, info } = await sharp(original, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize(1200, 630, { fit: 'cover', position: 'attention' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    files.push({
      kind: 'og_image' as const,
      key: `images/${id}/og_image.jpg`,
      body,
      type: 'image/jpeg',
      width: info.width,
      height: info.height,
    });
  }
  for (const { kind, size } of ['content', 'message', 'community'].includes(purpose) ? BLURRED : []) {
    const { data: body, info } = await sharp(original, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize(size, size, { fit: 'inside' })
      .blur(1)
      .webp({ quality: 60 })
      .toBuffer({ resolveWithObject: true });
    files.push({
      kind,
      key: `images/${id}/${kind}.webp`,
      body,
      type: 'image/webp',
      width: info.width,
      height: info.height,
    });
  }
  return files;
}

/** Zeilen für media_variants. */
export const variantRows = (id: string, files: Awaited<ReturnType<typeof imageFiles>>) =>
  files.map(({ kind, key, type, width, height }) => ({
    media_id: id,
    kind,
    storage_key: key,
    mime_type: type,
    width,
    height,
  }));

/**
 * Erzeugt aus einem hochgeladenen Bild die Fassungen für die Seite. Sie entstehen neu aus den Bildpunkten und
 * enthalten darum weder Standort noch andere Angaben der Kamera. Das Original wird danach gelöscht.
 */
export async function processImage(deps: ScanDeps, data: unknown) {
  const { db, storage } = deps;
  const { id } = rowJob.parse(data);
  const media = await db.media_assets.findUnique({ where: { id } });
  if (media?.status !== 'processing' || !media.storage_key) return 'obsolete';
  // Zuerst prüfen: Von einem gesperrten Bild entsteht keine Fassung, und das Original bleibt als Beleg liegen.
  if ((await scanMedia(deps, media, media.storage_key)) === 'blocked') return 'blocked';
  const original = await storage.get(media.storage_key);

  let files;
  try {
    files = await imageFiles(id, original, media.purpose);
  } catch {
    // Kein lesbares Bild: Ein neuer Versuch ändert daran nichts.
    await db.media_assets.update({ where: { id }, data: { status: 'failed' } });
    return 'failed';
  }

  for (const file of files) await storage.put(file.key, file.body, file.type);
  const display = files.find((f) => f.kind === 'display')!;
  await db.$transaction([
    db.media_variants.deleteMany({ where: { media_id: id } }),
    db.media_variants.createMany({
      data: variantRows(id, files),
    }),
    db.media_assets.update({
      where: { id },
      data: { status: 'ready', storage_key: null, width: display.width, height: display.height },
    }),
  ]);
  await storage.remove([media.storage_key]);
  return 'ready';
}
