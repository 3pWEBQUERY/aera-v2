import { redirect } from 'next/navigation';
import { confirmPath, nextPath, type SearchParams } from '@/lib/paths';
import { getUser, serverApi } from '@/lib/server';
import type { Providers } from '@/lib/types';
import { Gate } from './gate';
import { SignIn } from './sign-in';

export async function SignInPage({
  register,
  searchParams,
}: {
  register?: boolean;
  searchParams: SearchParams;
}) {
  const query = await searchParams;
  const mode = !register ? 'signIn' : query.als === 'mitglied' ? 'member' : 'creator';
  const next = nextPath(query.weiter, mode === 'creator' ? '/start' : undefined);
  const [user, providers] = await Promise.all([getUser(), serverApi<Providers>('/auth/providers')]);
  if (user) redirect(user.mfa_required ? confirmPath(next) : next);
  return (
    <Gate campaign={next.startsWith('/kooperationen?neu=1')}>
      <SignIn
        mode={mode}
        providers={providers ?? { apple: false, google: false }}
        next={next}
        failure={typeof query.fehler === 'string' ? query.fehler : undefined}
        sentByProvider={query.gesendet === '1'}
      />
    </Gate>
  );
}
