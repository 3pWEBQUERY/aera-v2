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

function hashOf(text: string) {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  // FNV-1a allein streut die letzten Bits schlecht. Das Nachmischen stammt aus MurmurHash3.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Welches Bild eine Person bekommt. Es hängt nur an ihrer Kennung und bleibt darum immer dasselbe. */
export const packAvatarIndex = (userId: string) => hashOf(userId) % AVATARS_PER_PACK;

/** Eigene Pakete, die der Creator hochlädt. */
export const OWN_PACKS_MAX = 10;
export const OWN_PACK_NAME_MAX = 40;
export const OWN_PACK_IMAGES_MAX = 64;
/** Ab so vielen Motiven wiederholt sich im Gespräch selten eines. */
export const OWN_PACK_IMAGES_GOOD = 20;
export const PACK_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Kleinere Bilder wirken unscharf. Gemessen an der kürzeren Seite. */
export const PACK_IMAGE_MIN_SIZE = 256;
/** So gross bleibt ein Bild gespeichert. */
export const PACK_IMAGE_SIZE = 512;

/**
 * Welches Bild aus einem eigenen Paket eine Person bekommt. Jedes Bild erhält je Person eine Punktzahl, das höchste
 * gewinnt. Kommt eines dazu oder fällt eines weg, behalten darum fast alle anderen ihr Gesicht.
 */
export function pickAvatar<T extends { id: string }>(userId: string, images: T[]): T | null {
  let best: T | null = null;
  let top = -1;
  for (const image of images) {
    const score = hashOf(userId + image.id);
    if (score > top) [best, top] = [image, score];
  }
  return best;
}
