import type { media_assets } from '@aera/db';
import { allVideoKeys, CAPTION_TYPE } from '@aera/core/video';
import type { ScanDeps } from './scan';

/**
 * Kopiert eine Datei samt allen Fassungen für einen Gast-Beitrag (P-4). Die Zeilen dazu hat die API schon angelegt. Das
 * Original hat die Prüfung hinter sich; wurde es inzwischen gelöscht oder gesperrt, entsteht keine Kopie.
 */
export async function copyMedia({ db, storage }: Pick<ScanDeps, 'db' | 'storage'>, copy: media_assets) {
  const parts = { media_variants: true, media_captions: true } as const;
  const own = await db.media_assets.findUniqueOrThrow({ where: { id: copy.id }, include: parts });
  const source = await db.media_assets.findUnique({ where: { id: copy.copied_from! }, include: parts });
  const pairs: { from?: string | null; to: string; type: string }[] = [
    ...(own.storage_key ? [{ from: source?.storage_key, to: own.storage_key, type: own.mime_type }] : []),
    ...own.media_variants.map(({ kind, storage_key, mime_type }) => ({
      from: source?.media_variants.find((file) => file.kind === kind)?.storage_key,
      to: storage_key,
      type: mime_type,
    })),
    ...own.media_captions.map(({ language, storage_key }) => ({
      from: source?.media_captions.find((file) => file.language === language)?.storage_key,
      to: storage_key,
      type: CAPTION_TYPE,
    })),
  ];
  const usable = source?.status === 'ready' && !source.deleted_at;
  if (usable && source.kind === 'video') {
    const to = allVideoKeys(copy.id);
    // Von einem Video nennt die Zeile nur die beste Fassung.
    allVideoKeys(source.id).forEach((from, i) => {
      if (from !== source.storage_key)
        pairs.push({
          from,
          to: to[i]!,
          type: from.endsWith('.mp4') ? 'video/mp4' : 'application/vnd.apple.mpegurl',
        });
    });
  }
  for (const { from, to, type } of usable ? pairs : [])
    // Eine kleinere Fassung und Untertitel, die nie ankamen, gibt es nicht immer.
    if (from && (await storage.size(from)) !== null)
      await storage.putStream(to, await storage.getStream(from), type);

  // Inzwischen kann auch die Kopie gelöscht oder gesperrt sein.
  const { count } = await db.media_assets.updateMany({
    where: { id: copy.id, status: 'processing' },
    data: { status: usable ? 'ready' : 'failed' },
  });
  if (count) return usable ? 'ready' : 'failed';
  await storage.remove(pairs.map((pair) => pair.to));
  return 'obsolete';
}
