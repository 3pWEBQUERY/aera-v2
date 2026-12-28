import type { Metadata } from 'next';
import { SignInPage } from '@/components/sign-in-page';
import { webOrigin } from '@/lib/config';
import { platformUrls } from '@/lib/platform-seo';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [t, { als }] = await Promise.all([getMessages(), searchParams]);
  const member = als === 'mitglied';
  return {
    title: member ? t.signIn.memberPage : t.signIn.creatorPage,
    description: member ? t.member.discoverText : t.home.hero.lede,
    alternates: await platformUrls(webOrigin() + '/registrieren' + (member ? '?als=mitglied' : '')),
  };
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SignInPage register searchParams={searchParams} />;
}
