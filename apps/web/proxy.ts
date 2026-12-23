import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, bucketOrigin, creatorHost, stripeKey, webOrigin } from './lib/config';

/** Was ausser Startseite und Beiträgen auf der Domain eines Creators liegt. */
const OWN = ['/links', '/vorschaubild', '/sitemap.xml', '/robots.txt'];

/**
 * Pfad der Seite, wenn die Anfrage an die Domain eines Creators geht: «mira.aera.example/» zeigt «/c/mira». Alles
 * andere, etwa die Anmeldung, liegt auf der Hauptdomain; dafür ergibt sich null.
 */
function creatorPath(host: string, pathname: string) {
  const suffix = `.${creatorHost()}`;
  const handle = host.toLowerCase().endsWith(suffix) ? host.slice(0, -suffix.length).toLowerCase() : '';
  if (!/^[a-z0-9-]+$/.test(handle)) return '';
  if (pathname === '/') return `/c/${handle}`;
  const own = /^\/(beitrag|produkt)\//.test(pathname) || OWN.includes(pathname);
  return own ? `/c/${handle}${pathname}` : null;
}

/**
 * Leitet /v1 an die API weiter. Browser, Web und API teilen sich so eine Adresse, und das Sitzungs-Cookie
 * braucht keine Freigabe über Domains hinweg. Alle Seiten erhalten eine strenge Content-Security-Policy.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/v1/')) return NextResponse.rewrite(new URL(pathname + search, API_URL));

  const site = creatorPath(request.headers.get('host') ?? '', pathname);
  if (site === null) return NextResponse.redirect(new URL(pathname + search, webOrigin()));

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  // Zahlungsfelder kommen in Rahmen von Stripe. Die Regel gilt überall, denn sie bleibt beim Wechsel der Seite ohne
  // Neuladen bestehen, etwa auf dem Weg ins Konto.
  const pay = Boolean(stripeKey());
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:${pay ? ' https://*.stripe.com' : ''}`,
    `media-src 'self' blob: ${bucketOrigin()}`,
    `connect-src 'self' ${bucketOrigin()}${pay ? ' https://api.stripe.com' : ''}`,
    ...(pay ? [`frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com`] : []),
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  headers.set('x-nonce', nonce);
  const response = site
    ? NextResponse.rewrite(new URL(site + search, request.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|.*\\.(?:jpg|png|svg|ico|woff2|mp4)$).*)'] };
