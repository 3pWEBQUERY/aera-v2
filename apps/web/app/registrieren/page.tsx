import type { Metadata } from 'next';
import { SignInPage } from '@/components/sign-in-page';
import type { SearchParams } from '@/lib/paths';
import { getLocale } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getLocale()) === 'de' ? 'Seite erstellen' : 'Create your page' };
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SignInPage creator searchParams={searchParams} />;
}
