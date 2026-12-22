import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, bucketOrigin } from './lib/config';

/**
 * Leitet /v1 an die API weiter. Browser, Web und API teilen sich so eine Adresse, und das Sitzungs-Cookie
 * braucht keine Freigabe über Domains hinweg. Alle Seiten erhalten eine strenge Content-Security-Policy.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/v1/')) return NextResponse.rewrite(new URL(pathname + search, API_URL));

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `connect-src 'self' ${bucketOrigin()}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  headers.set('x-nonce', nonce);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|.*\\.(?:jpg|png|svg|ico|woff2|mp4)$).*)'] };
