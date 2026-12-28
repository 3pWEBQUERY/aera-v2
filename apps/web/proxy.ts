import { validSlug, hubPaths } from '@aera/core/website';
import { isLocale } from '@aera/core/translation';
import { footballPath, sponsoringUrl } from '@aera/core/page';
import { NextResponse, type NextRequest } from 'next/server';
import { hostname as readHostname, domainUrl } from '@aera/core/domain';
import { PLAYER_ORIGINS } from '@aera/core/channels';
import { EMBED_ORIGINS } from '@aera/core/link-page';
import {
  API_URL,
  bucketOrigin,
  creatorHost,
  helpOrigin,
  linkOrigin,
  LOCALE_HEADER,
  OWN_DOMAIN_HEADER,
  stripeKey,
  webOrigin,
} from './lib/config';

/** Was ausser Startseite und Beiträgen auf der Domain eines Creators liegt. */
const OWN = ['/links', '/forum', '/chat', '/vorschaubild', '/podcastbild', '/sitemap.xml', '/robots.txt'];

/** Name der Seite, wenn die Anfrage an «mira.aera.example» geht. */
function subdomain(host: string) {
  const suffix = `.${creatorHost()}`;
  const handle = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
  return /^[a-z0-9-]+$/.test(handle) ? handle : '';
}

interface OwnDomain {
  handle: string;
  primary: string;
}
const known = new Map<string, { until: number; domain: OwnDomain | null }>();
const REMEMBER = 60_000;
/** Eigene Domain eines Creators (S-2). Die Antwort gilt eine Minute, damit nicht jeder Aufruf die API fragt. */
async function ownDomain(host: string): Promise<OwnDomain | null> {
  const name = host === creatorHost() ? null : readHostname(host.replace(/:\d+$/, ''));
  if (!name || name === new URL(webOrigin()).hostname) return null;
  const cached = known.get(name);
  if (cached && cached.until > Date.now()) return cached.domain;
  const response = await fetch(`${API_URL}/v1/hosts/${name}`, { cache: 'no-store' }).catch(() => null);
  // Antwortet die API gerade nicht, gilt weiter, was zuletzt stimmte.
  if (!response || (!response.ok && response.status !== 404)) return cached?.domain ?? null;
  const domain = response.ok ? ((await response.json()) as OwnDomain) : null;
  // Fremde können beliebige Namen schicken; der Speicher darf davon nicht wachsen.
  if (known.size >= 1000) known.clear();
  known.set(name, { until: Date.now() + REMEMBER, domain });
  return domain;
}

/**
 * Pfad der Seite auf der Adresse eines Creators: «mira.aera.example/» zeigt «/c/mira». Alles andere, etwa die
 * Anmeldung, liegt auf der Hauptdomain; dafür ergibt sich null.
 */
function creatorPath(handle: string, pathname: string) {
  if (pathname === '/') return `/c/${handle}`;
  const own =
    /^\/(aktion|beitrag|produkt|bundle|kurs|links|forum|chat|kaufen|serie|vereinsheft)\//.test(pathname) ||
    OWN.includes(pathname) ||
    validSlug(pathname.slice(1)) ||
    Object.values(hubPaths).includes(pathname.slice(1));
  return own ? `/c/${handle}${pathname}` : null;
}

/** Kurze Domain: «kurz.example/mira» zeigt die Link-Seite, «/mira/tour» eine weitere. Alles andere liegt auf der Hauptdomain. */
function shortPath(pathname: string) {
  const [, handle, slug = ''] = pathname.toLowerCase().match(/^\/@?([a-z0-9-]+)(\/[a-z0-9-]+)?\/?$/) ?? [];
  return handle ? `/c/${handle}/links${slug}` : null;
}

/**
 * Leitet /v1 an die API weiter. Browser, Web und API teilen sich so eine Adresse, und das Sitzungs-Cookie
 * braucht keine Freigabe über Domains hinweg. Alle Seiten erhalten eine strenge Content-Security-Policy.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/fm-reader/')) {
    const response = NextResponse.next();
    response.headers.set(
      'content-security-policy',
      "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'",
    );
    response.headers.set('referrer-policy', 'no-referrer');
    return response;
  }
  if (pathname.startsWith('/v1/')) return NextResponse.rewrite(new URL(pathname + search, API_URL));

  const host = (request.headers.get('host') ?? '').toLowerCase();
  const sub = subdomain(host);
  const short = linkOrigin();
  const isShort = short !== undefined && host === new URL(short).host;
  const own = sub || isShort ? null : await ownDomain(host);
  const help = sub === 'help';
  const handle = sub || own?.handle;
  const sponsor = sub === 'sponsoring';
  const main = new URL(webOrigin());
  // Nur das öffentliche HTML-Widget darf von einer fremden Website eingebettet werden.
  if (sponsor && /^\/einbetten\/[a-z0-9-]{3,40}$/.test(pathname)) return NextResponse.next();
  const market = sponsor && (pathname === '/pakete' || pathname === '/plan' || pathname === '/kampagnen');
  const kit = sponsor && pathname.match(/^\/kit\/([a-z0-9-]{1,40})$/);
  const directory = new URL(sponsoringUrl(webOrigin()));
  if (
    directory.host !== main.host &&
    (host === main.host || sponsor) &&
    (pathname === '/sponsoring' ||
      (sponsor && pathname === '/' && request.nextUrl.searchParams.has('creator')))
  ) {
    const name = request.nextUrl.searchParams.get('creator') ?? '';
    const target = /^[a-z0-9-]{1,40}$/.test(name) ? new URL(sponsoringUrl(webOrigin(), name)) : directory;
    target.search = search;
    target.searchParams.delete('creator');
    const language = request.cookies.get('locale')?.value;
    if (isLocale(language) && !target.searchParams.has('sprache'))
      target.searchParams.set('sprache', language);
    const response = NextResponse.redirect(target, 307);
    response.headers.set('cache-control', 'private, no-store');
    return response;
  }
  if (!handle && !isShort && /^\/hilfe(?:\/|$)/.test(pathname)) {
    // Das Hilfecenter hat eine eigene Domain. Eine persönliche Weiterleitung darf nicht im Cache bleiben.
    const url = new URL(helpOrigin() + (pathname.slice(6) || '/') + search);
    const language = request.cookies.get('locale')?.value;
    if (isLocale(language) && !url.searchParams.has('sprache')) url.searchParams.set('sprache', language);
    const redirect = NextResponse.redirect(url, 307);
    redirect.headers.set('cache-control', 'private, no-store');
    return redirect;
  }
  const football =
    sub === 'fm' ||
    (host === 'fm.localhost:' + new URL(webOrigin()).port && process.env.NODE_ENV === 'development');
  const site = sponsor
    ? kit || market || pathname === '/'
      ? '/sponsoring'
      : ['/sitemap.xml', '/robots.txt'].includes(pathname)
        ? pathname
        : null
    : football
      ? footballPath(pathname)
      : help
        ? '/hilfe' + (pathname === '/' ? '' : pathname)
        : isShort
          ? shortPath(pathname)
          : handle
            ? creatorPath(handle, pathname)
            : '';
  if (own && domainUrl(webOrigin(), own.primary) !== domainUrl(webOrigin(), host.replace(/:\d+$/, '')))
    return NextResponse.redirect(new URL(pathname + search, domainUrl(webOrigin(), own.primary)), 308);
  if (site === null) return NextResponse.redirect(new URL(pathname + search, webOrigin()));

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  // Zahlungsfelder kommen in Rahmen von Stripe. Die Regel gilt überall, denn sie bleibt beim Wechsel der Seite ohne
  // Neuladen bestehen, etwa auf dem Weg ins Konto.
  const pay = Boolean(stripeKey());
  // Player anderer Dienste gibt es auf Link-Seiten und, wenn ein Kanal live ist, auf der Startseite eines Creators.
  const embeds = /^\/c\/[^/]+\/links(\/|$)/.test(site || pathname);
  const live = /^\/c\/[^/]+\/?$/.test(site || pathname);
  const frames = [
    ...(pay ? ['https://js.stripe.com', 'https://*.js.stripe.com', 'https://hooks.stripe.com'] : []),
    ...(embeds ? EMBED_ORIGINS : live ? PLAYER_ORIGINS : []),
  ];
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:${pay ? ' https://*.stripe.com' : ''}`,
    `media-src 'self' blob: ${bucketOrigin()}`,
    `connect-src 'self' ${bucketOrigin()}${pay ? ' https://api.stripe.com' : ''}`,
    ...(frames.length ? [`frame-src ${frames.join(' ')}`] : []),
    // Ohne eigene Angabe gälte script-src, und das lässt mit strict-dynamic keinen Service Worker zu.
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  headers.set('x-nonce', nonce);
  headers.delete(OWN_DOMAIN_HEADER);
  if (own) headers.set(OWN_DOMAIN_HEADER, own.primary);
  headers.delete(LOCALE_HEADER);
  const wanted = request.nextUrl.searchParams.get('sprache');
  const locale = isLocale(wanted) ? wanted : null;
  if (locale) headers.set(LOCALE_HEADER, locale);
  const target = site ? new URL(site + search, request.url) : null;
  if (kit && target) target.searchParams.set('creator', kit[1]!);
  if (sponsor && target) {
    target.searchParams.set('bereich', market ? pathname.slice(1) : 'creator');
    if (!kit) target.searchParams.delete('creator');
  }
  const response = target
    ? NextResponse.rewrite(target, { request: { headers } })
    : NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  // Auf der Adresse des Creators bleibt die Wahl. Auf der Hauptdomain gilt weiter die Sprache des Kontos.
  if (
    locale &&
    site &&
    !request.headers.has('next-router-prefetch') &&
    !request.headers.get('purpose')?.includes('prefetch')
  )
    response.cookies.set('locale', locale, {
      maxAge: 31_536_000,
      sameSite: 'lax',
      secure: webOrigin().startsWith('https:'),
    });
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|.*\\.(?:jpg|png|webp|svg|ico|woff2|mp4|vtt)$).*)'],
};
