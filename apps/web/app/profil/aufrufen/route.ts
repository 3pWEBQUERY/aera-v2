import { domainUrl, hostname } from '@aera/core/domain';
import { creatorUrl } from '@aera/core/page';
import type { NextRequest } from 'next/server';
import { API_URL, webOrigin } from '@/lib/config';
import { creatorPath, GUEST_RETURN, privateRedirect, VISIT_PATH } from '@/lib/profile-visit';
import { getUser } from '@/lib/server';

/** Das Sitzungscookie wird ausschliesslich auf Ovateo ausgewertet. Keine Sitzung auf der fremden Domain. */
export async function GET(request: NextRequest) {
  const main = new URL(webOrigin());
  const params = request.nextUrl.searchParams;
  const domain = params.get('domain');
  const path = params.get('pfad');
  const reject = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  if (
    !domain ||
    hostname(domain) !== domain ||
    domain === main.hostname ||
    domain.endsWith('.' + main.hostname) ||
    !path ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    /[\\#\r\n]/.test(path)
  )
    return reject();

  const host = request.headers.get('host')?.toLowerCase();
  if (host !== main.host) {
    if (host !== new URL(domainUrl(main.origin, domain)).host) return reject();
    return privateRedirect(new URL(VISIT_PATH + request.nextUrl.search, main));
  }
  // Nur eine aktuell verifizierte Hauptdomain darf als Rücksprungziel dienen.
  const lookup = await fetch(`${API_URL}/v1/hosts/${domain}`, { cache: 'no-store' });
  if (!lookup.ok) return reject();
  const { primary, handle } = (await lookup.json()) as { primary: string; handle: string };
  const guest = new URL(domainUrl(main.origin, domain) + path);
  if (
    primary !== domain ||
    !/^[a-z0-9-]+$/.test(handle) ||
    !creatorPath(handle, guest.pathname) ||
    guest.searchParams.has(GUEST_RETURN)
  )
    return reject();

  const user = request.cookies.has('session') && (await getUser());
  if (user && !user.mfa_required) {
    // Ohne gemeinsames Cookie (z.B. lokal) bleibt der angemeldete Aufruf auf der Hauptdomain.
    const home = process.env.COOKIE_DOMAIN ? creatorUrl(main.origin, handle) : `${main.origin}/c/${handle}`;
    return privateRedirect(new URL(home + (guest.pathname === '/' ? '' : guest.pathname) + guest.search));
  }
  guest.searchParams.set(GUEST_RETURN, '1');
  return privateRedirect(guest);
}
