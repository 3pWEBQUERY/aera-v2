import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Onboarding } from '@/components/onboarding/onboarding';
import { creatorHost } from '@/lib/config';
import { confirmPath, type SearchParams } from '@/lib/paths';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Onboarding as Data } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).onboarding.title };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { werber } = await searchParams;
  const referral = typeof werber === 'string' ? werber.slice(0, 40) : undefined;
  const here = referral ? `/start?${new URLSearchParams({ werber: referral })}` : '/start';
  const user = await requireUser(here);
  // Solange jemand für eine andere Seite handelt, gehören alle Änderungen dorthin.
  if (user.team) redirect('/team');
  // Mit der Seite wird der zweite Faktor zur Pflicht, darum zählt er schon vor der ersten Eingabe.
  if (!user.creator_id && user.mfa_enabled && !user.mfa_verified) redirect(`${confirmPath(here)}&vorab=1`);
  const data = await serverApi<Data>('/onboarding');
  if (!data) redirect('/anmelden?weiter=%2Fstart');
  if (data.completed) redirect('/seite');
  return <Onboarding userId={user.id} initial={data} host={creatorHost()} referral={referral} />;
}
