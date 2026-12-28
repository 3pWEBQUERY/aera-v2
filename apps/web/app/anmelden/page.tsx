import type { Metadata } from 'next';
import { SignInPage } from '@/components/sign-in-page';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).home.nav.signIn, robots: { index: false } };
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SignInPage searchParams={searchParams} />;
}
