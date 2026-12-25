export const API_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export const webOrigin = () => new URL(process.env.WEB_ORIGIN ?? 'http://localhost:3000').origin;

export const helpOrigin = () => {
  const url = new URL(webOrigin());
  url.hostname = 'help.' + url.hostname;
  return url.origin;
};

/** Kurze Domain nur für Link-Seiten: <Domain>/<name>. Leer, solange es keine gibt; dann gilt name.<Domain>/links. */
export const linkOrigin = () =>
  process.env.LINK_ORIGIN ? new URL(process.env.LINK_ORIGIN).origin : undefined;

/** Sprache, die jemand auf der Seite eines Creators gewählt hat (?sprache=en). Setzt nur proxy.ts. */
export const LOCALE_HEADER = 'x-page-locale';
/** Setzt nur proxy.ts: die eigene Domain, unter der eine Creator-Seite aufgerufen wurde (S-2). */
export const OWN_DOMAIN_HEADER = 'x-aera-own-domain';

/** Unter dieser Domain liegen die Seiten der Creator: name.<host>. */
export const creatorHost = () => new URL(webOrigin()).host;

/** Öffentlicher Schlüssel von Stripe für die Kasse, vor der Freigabe nur aus dem Testmodus. Ohne ihn fehlen die Knöpfe zum Kaufen. */
export function stripeKey() {
  const key = process.env.STRIPE_PUBLISHABLE_KEY;
  return key?.startsWith('pk_test_') ? key : null;
}

/** Adresse, an die der Browser Dateien hochlädt. */
export function bucketOrigin() {
  const { BUCKET_ENDPOINT, BUCKET_NAME, BUCKET_URL_STYLE } = process.env;
  if (!BUCKET_ENDPOINT) return '';
  const url = new URL(BUCKET_ENDPOINT);
  if (BUCKET_URL_STYLE !== 'path') url.hostname = `${BUCKET_NAME}.${url.hostname}`;
  return url.origin;
}
