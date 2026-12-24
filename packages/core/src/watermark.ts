/** Persönliches Wasserzeichen in Downloads (I-10). Regeln, die API, Worker und Web gemeinsam nutzen. */

const MB = 1024 * 1024;
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
/** Der Worker hält die ganze Datei im Speicher. */
export const MARK_MAX_BYTES = 60 * MB;
/** So lange liegt eine gezeichnete Kopie bereit, danach entsteht sie bei Bedarf neu. */
export const COPY_HOURS = 24;

/** Art der Datei, wenn sie ein Wasserzeichen tragen kann, sonst null. */
export function markableType(file: { file_name: string; size_bytes: number }): string | null {
  const ending = /\.([^.]+)$/.exec(file.file_name.toLowerCase())?.[1] ?? '';
  return file.size_bytes <= MARK_MAX_BYTES ? (TYPES[ending] ?? null) : null;
}

/** Ohne I, L, O und U, damit sich niemand verliest (Crockford). */
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const markCode = (random: Uint8Array) =>
  Array.from(random.subarray(0, 8), (byte) => SIGNS[byte % 32]).join('');
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
/** Liest einen abgetippten Code, auch klein, mit Strichen oder mit O statt 0. */
export function readCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  return code.length === 8 && [...code].every((sign) => SIGNS.includes(sign)) ? code : null;
}
