import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, webOrigin } from '@/lib/config';

/** Persönlicher Link eines Fans (W-4). Unbekannte führen auf die Seite «Nicht gefunden» statt auf eine Fehlermeldung. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const forwarded = request.headers.get('x-forwarded-for');
  const response = await fetch(`${API_URL}/e/${encodeURIComponent(code)}`, {
    redirect: 'manual',
    cache: 'no-store',
    headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
  });
  const target = response.headers.get('location') ?? new URL('/nicht-gefunden', webOrigin()).href;
  return NextResponse.redirect(target, { status: 302, headers: { 'cache-control': 'no-store' } });
}
