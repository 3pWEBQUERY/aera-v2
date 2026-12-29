import { domainUrl } from '@aera/core/domain';
import { validSlug, hubPaths } from '@aera/core/website';
import { NextResponse, type NextRequest } from 'next/server';
import { webOrigin } from './config';

const FILES = ['/vorschaubild', '/podcastbild', '/sitemap.xml', '/robots.txt'];
const OWN = ['/links', '/forum', '/chat', ...FILES];

/** Dieselbe Pfadliste beim Aufruf der Creator-Domain und beim Wechsel zu Ovateo. */
export function creatorPath(handle: string, pathname: string) {
  if (pathname === '/') return `/c/${handle}`;
  const own =
    /^\/(aktion|beitrag|produkt|bundle|kurs|links|forum|chat|kaufen|serie|vereinsheft)\//.test(pathname) ||
    OWN.includes(pathname) ||
    validSlug(pathname.slice(1)) ||
    Object.values(hubPaths).includes(pathname.slice(1));
  return own ? `/c/${handle}${pathname}` : null;
}

export const VISIT_PATH = '/profil/aufrufen';
export const GUEST_RETURN = '_ov_gast';
const secure = () => webOrigin().startsWith('https:');
const visitCookie = () => (secure() ? '__Host-ov-visit' : 'ov-visit');

export function privateRedirect(url: URL) {
  const response = NextResponse.redirect(url, 303);
  response.headers.set('cache-control', 'private, no-store');
  response.headers.set('referrer-policy', 'no-referrer');
  return response;
}

/** Nur bei einem Seitenaufruf. Ein eingebettetes Bild oder Prefetch darf keinen Kontowechsel auslösen. */
export function profileVisit(request: NextRequest, domain: string) {
  const { pathname, search, searchParams } = request.nextUrl;
  const headers = request.headers;
  if (
    request.method !== 'GET' ||
    !headers.get('accept')?.includes('text/html') ||
    (headers.has('sec-fetch-dest') && headers.get('sec-fetch-dest') !== 'document') ||
    headers.has('rsc') ||
    headers.has('next-router-prefetch') ||
    headers.get('purpose')?.includes('prefetch') ||
    headers.get('sec-purpose')?.includes('prefetch') ||
    FILES.includes(pathname)
  )
    return;
  const cookie = request.cookies.get(visitCookie())?.value;
  const options = { secure: secure(), httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 30 };
  if (searchParams.has(GUEST_RETURN)) {
    // Ohne Cookies direkt als Gast anzeigen. So entsteht auch im privaten Browser keine Schleife.
    if (!cookie) return;
    const clean = new URL(domainUrl(webOrigin(), domain) + pathname + search);
    clean.searchParams.delete(GUEST_RETURN);
    const response = privateRedirect(clean);
    response.cookies.set(visitCookie(), 'return', options);
    return response;
  }
  if (cookie === 'return') return;
  const url = new URL(VISIT_PATH, webOrigin());
  url.searchParams.set('domain', domain);
  url.searchParams.set('pfad', pathname + search);
  const response = privateRedirect(url);
  // Dieses kurzlebige Merkmal enthält weder Identität noch Berechtigungen.
  response.cookies.set(visitCookie(), 'check', options);
  return response;
}

export function finishVisit(request: NextRequest, response: NextResponse) {
  if (
    request.cookies.get(visitCookie())?.value === 'return' &&
    request.headers.get('accept')?.includes('text/html')
  ) {
    response.cookies.set(visitCookie(), '', { secure: secure(), httpOnly: true, path: '/', maxAge: 0 });
    response.headers.set('cache-control', 'private, no-store');
  }
}
