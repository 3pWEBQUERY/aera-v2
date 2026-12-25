import { randomUUID } from 'node:crypto';
import { PACK_IMAGE_SIZE } from '@aera/core/avatar-packs';
import type { CoverCrop } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import sharp from 'sharp';
import type { Context } from '../context';
import { invalidField } from './problem';

type AvatarChange = { avatar_media_id?: string | null; avatar_crop?: CoverCrop };
type Owner = { creator_id: string; purpose: 'public_image' } | { uploaded_by: string; purpose: 'avatar' };

/**
 * Die quadratische Fassung entsteht einmal beim Speichern aus dem geprüften Bild. So zeigen auch kleine
 * Profilbilder in Listen und Kommentaren denselben Ausschnitt, ohne das ganze Bild zu laden.
 */
export async function withAvatar<T>(
  { db, storage }: Context,
  { avatar_media_id: id, avatar_crop: crop }: AvatarChange,
  owner: Owner,
  edit: (apply: (tx: DbLike) => Promise<void>) => Promise<T>,
): Promise<T> {
  if (!crop) return edit(async () => {});
  if (!id) throw invalidField('avatar_media_id', 'missing', 'Zum Ausschnitt gehört ein Profilbild');
  const source = await db.media_variants.findFirst({
    where: {
      media_id: id,
      kind: 'display',
      media_assets: { ...owner, kind: 'image', status: 'ready', deleted_at: null },
    },
  });
  if (!source) throw invalidField('avatar_media_id', 'not_found', 'Dieses Bild gibt es nicht');
  const image = sharp(await storage.get(source.storage_key));
  const { width, height } = await image.metadata();
  const side = Math.max(1, Math.round((Math.min(width, height) * 100) / crop.zoom));
  const left = Math.round(((width - side) * crop.x) / 100);
  const top = Math.round(((height - side) * crop.y) / 100);
  const { data, info } = await image
    .extract({ left, top, width: side, height: side })
    .resize(PACK_IMAGE_SIZE, PACK_IMAGE_SIZE, { withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  const version = randomUUID();
  const key = `images/${id}/avatar-${version}.webp`;
  const file = { storage_key: key, mime_type: 'image/webp', width: info.width, height: info.height };
  await storage.put(key, data, file.mime_type);

  // Die bisherige Datei bleibt bis zum Commit gültig. Bei einem Fehler nur den neuen Entwurf verwerfen.
  let discard: string | undefined = key;
  let previous: string | undefined;
  try {
    const result = await edit(async (tx) => {
      await tx.media_assets.update({
        where: { id, ...owner, deleted_at: null, status: 'ready' },
        data: { avatar_crop: { ...crop, version, size: info.width } },
      });
      const media_id_kind = { media_id: id, kind: 'avatar' };
      previous = (await tx.media_variants.findUnique({ where: { media_id_kind } }))?.storage_key;
      await tx.media_variants.upsert({
        where: { media_id_kind },
        create: { ...media_id_kind, ...file },
        update: file,
      });
    });
    discard = previous;
    return result;
  } finally {
    if (discard) await storage.remove([discard]).catch(() => {});
  }
}
