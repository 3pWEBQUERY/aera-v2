/**
 * Pakete mit Profilbildern für Mitglieder ohne eigenes Bild. Die Bilder liegen als `01.webp`, `02.webp` … unter
 * `apps/web/public/avatare/<Paket>`. Browser behalten sie ein Jahr lang: Ein anderes Bild braucht einen neuen Namen,
 * und wer die Zahl ändert, gibt vielen Mitgliedern ein neues Gesicht.
 */
export const AVATAR_PACKS = ['glow', 'collage', 'heroes', 'doodles', 'monsters'] as const;
export type AvatarPack = (typeof AVATAR_PACKS)[number];
export const AVATARS_PER_PACK = 32;
/** Kantenlänge in Pixeln. */
export const PACK_AVATAR_SIZE = 256;

export const isAvatarPack = (value: unknown): value is AvatarPack =>
  AVATAR_PACKS.includes(value as AvatarPack);

/** Pfad des Bildes mit dieser Nummer, ab 0. */
export const packAvatarPath = (pack: AvatarPack, index: number) =>
  `/avatare/${pack}/${String(index + 1).padStart(2, '0')}.webp`;

/** Welches Bild eine Person bekommt. Es hängt nur an ihrer Kennung und bleibt darum immer dasselbe. */
export function packAvatarIndex(userId: string) {
  let hash = 0x811c9dc5;
  for (const char of userId) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  // FNV-1a allein streut die letzten Bits schlecht. Das Nachmischen stammt aus MurmurHash3.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) % AVATARS_PER_PACK;
}
