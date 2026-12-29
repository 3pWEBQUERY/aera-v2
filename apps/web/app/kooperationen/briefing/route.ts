import { NextResponse, type NextRequest } from 'next/server';
import { sponsoringUrl } from '@aera/core/page';
import { webOrigin } from '@/lib/config';
import { readDraft, importLimit } from '@/lib/sponsoring';

// Host-only handoff across the public portal and the account site. The URL and
// the sign-in email carry only a correlation ID. No campaign is created here.
export async function POST(request: NextRequest) {
  const home = new URL(webOrigin());
  if (
    request.headers.get('host') !== home.host ||
    request.headers.get('origin') !== new URL(sponsoringUrl(home.origin)).origin
  )
    return new Response(null, { status: 403 });
  if (
    !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
    Number(request.headers.get('content-length') ?? Infinity) > 16000
  )
    return new Response(null, { status: 400 });
  const form = await request.formData();
  if (form.get('consent') !== 'yes') return new Response(null, { status: 400 });
  const raw = form.get('brief');
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > importLimit)
    return new Response(null, { status: 400 });
  let payload;
  try {
    payload = readDraft(JSON.parse(raw));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!Object.values(payload).some((v) => v.trim())) return new Response(null, { status: 400 });
  const id = crypto.randomUUID();
  const target = new URL('/kooperationen?neu=1', home);
  target.searchParams.set('entwurf', id);
  target.searchParams.set('sprache', form.get('lang') === 'de' ? 'de' : 'en');
  const res = NextResponse.redirect(target, 303);
  res.headers.set('Cache-Control', 'private, no-store');
  res.cookies.set('ovateo-brief', id + '.' + Buffer.from(JSON.stringify(payload)).toString('base64url'), {
    secure: home.protocol === 'https:',
    httpOnly: true,
    sameSite: 'lax',
    path: '/kooperationen',
    maxAge: 900,
  });
  return res;
}
