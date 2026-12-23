import type { Metadata } from 'next';
import { SignInPage } from '@/components/sign-in-page';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [t, { als }] = await Promise.all([getMessages(), searchParams]);
  return { title: als === 'mitglied' ? t.signIn.memberPage : t.signIn.creatorPage };
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SignInPage register searchParams={searchParams} />;
}
