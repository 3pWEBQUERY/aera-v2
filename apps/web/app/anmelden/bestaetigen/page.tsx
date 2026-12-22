import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfirmMfa } from '@/components/confirm-mfa';
import { Gate } from '@/components/gate';
import { nextPath, type SearchParams } from '@/lib/paths';
import { getLocale, getUser } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getLocale()) === 'de' ? 'Anmeldung bestätigen' : 'Confirm your sign-in' };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const next = nextPath(query.weiter);
  const user = await getUser();
  if (!user) redirect(`/anmelden?weiter=${encodeURIComponent(next)}`);
  // «vorab»: Vor dem Erstellen einer Seite, auch wenn die Anmeldung allein ihn noch nicht verlangt.
  const wanted = user.mfa_required || (query.vorab === '1' && user.mfa_enabled && !user.mfa_verified);
  if (!wanted) redirect(next);
  return (
    <Gate>
      <ConfirmMfa
        next={next}
        hasApp={user.mfa_methods.includes('totp')}
        hasPasskey={user.mfa_methods.includes('passkey')}
      />
    </Gate>
  );
}
