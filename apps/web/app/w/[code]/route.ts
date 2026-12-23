import { NextResponse, type NextRequest } from 'next/server';
import { webOrigin } from '@/lib/config';

/** Werbelink eines Creators (W-2). Der Code reist in der Adresse mit, bis Schritt 1 den neuen Creator anlegt. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const next = `/start?${new URLSearchParams({ werber: (await params).code.slice(0, 40) })}`;
  return NextResponse.redirect(
    new URL(`/registrieren?${new URLSearchParams({ weiter: next })}`, webOrigin()),
    302,
  );
}
