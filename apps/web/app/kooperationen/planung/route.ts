import { sponsorPlan } from '@aera/core/market';
import { sponsoringUrl } from '@aera/core/page';
import { isLocale } from '@aera/core/translation';
import { NextResponse, type NextRequest } from 'next/server';
import { webOrigin } from '@/lib/config';

// Host-only handoff from the public catalogue. No account write until the owner
// confirms the draft after sign-in. The redirect contains only a short-lived ID.
export async function POST(request: NextRequest) {
  const home = new URL(webOrigin());
  if (
    request.headers.get('host') !== home.host ||
    request.headers.get('origin') !== new URL(sponsoringUrl(home.origin)).origin
  )
    return new Response(null, { status: 403 });
  if (
    !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
    Number(request.headers.get('content-length') ?? Infinity) > 6000
  )
    return new Response(null, { status: 400 });
  const body = await request.formData();
  const raw = body.get('plan');
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 1800) return new Response(null, { status: 400 });
  let data;
  try {
    data = sponsorPlan.parse(JSON.parse(raw));
  } catch {
    return new Response(null, { status: 400 });
  }
  const id = crypto.randomUUID();
  const target = new URL('/kooperationen', home);
  target.searchParams.set('planung', id);
  const lang = body.get('lang');
  if (isLocale(lang)) target.searchParams.set('sprache', lang);
  const response = NextResponse.redirect(target, 303);
  response.headers.set('cache-control', 'private, no-store');
  response.cookies.set('ovateo-plan', id + '.' + Buffer.from(JSON.stringify(data)).toString('base64url'), {
    secure: home.protocol === 'https:',
    httpOnly: true,
    sameSite: 'lax',
    path: '/kooperationen',
    maxAge: 900,
  });
  return response;
}
