export const API_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/** Unter dieser Domain liegen die Seiten der Creator: name.<host>. */
export const creatorHost = () => new URL(process.env.WEB_ORIGIN ?? 'http://localhost:3000').host;

/** Adresse, an die der Browser Dateien hochlädt. */
export function bucketOrigin() {
  const { BUCKET_ENDPOINT, BUCKET_NAME, BUCKET_URL_STYLE } = process.env;
  if (!BUCKET_ENDPOINT) return '';
  const url = new URL(BUCKET_ENDPOINT);
  if (BUCKET_URL_STYLE !== 'path') url.hostname = `${BUCKET_NAME}.${url.hostname}`;
  return url.origin;
}
