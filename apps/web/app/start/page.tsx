import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Onboarding } from '@/components/onboarding/onboarding';
import { creatorHost } from '@/lib/config';
import { confirmPath } from '@/lib/paths';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Onboarding as Data } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).onboarding.title };
}

export default async function Page() {
  const user = await requireUser('/start');
  // Mit der Seite wird der zweite Faktor zur Pflicht, darum zählt er schon vor der ersten Eingabe.
  if (!user.creator_id && user.mfa_enabled && !user.mfa_verified)
    redirect(`${confirmPath('/start')}&vorab=1`);
  const data = await serverApi<Data>('/onboarding');
  if (!data) redirect('/anmelden?weiter=%2Fstart');
  if (data.completed) redirect('/seite');
  return <Onboarding initial={data} host={creatorHost()} />;
}
