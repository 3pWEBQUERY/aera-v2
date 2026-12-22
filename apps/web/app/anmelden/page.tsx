import type { Metadata } from 'next';
import { SignInPage } from '@/components/sign-in-page';
import type { SearchParams } from '@/lib/paths';
import { getLocale } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getLocale()) === 'de' ? 'Anmelden' : 'Sign in' };
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SignInPage searchParams={searchParams} />;
}
