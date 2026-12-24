import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Calculator } from '@/components/home/calculator';
import { Films } from '@/components/home/films';
import { Glass } from '@/components/home/glass';
import { Hero } from '@/components/home/hero';
import { Fans, Manifest, Start, StudioLedger, Ways } from '@/components/home/sections';
import { Shell } from '@/components/home/shell';
import { getMessages, getUser } from '@/lib/server';

export const viewport: Viewport = { themeColor: '#242333' };

export async function generateMetadata(): Promise<Metadata> {
  const { metaTitle, metaDescription } = (await getMessages()).home;
  return { title: { absolute: metaTitle }, description: metaDescription };
}

export default async function Page() {
  // Die Startseite bleibt erreichbar, auch wenn die API nicht antwortet.
  const [user, incoming] = await Promise.all([getUser().catch(() => null), headers()]);
  return (
    <Shell
      visitor={!user ? 'guest' : user.creator_id || user.team ? 'creator' : 'fan'}
      nonce={incoming.get('x-nonce') ?? undefined}
    >
      <Films>
        <Hero />
        <Manifest />
        <Ways />
        <Glass />
      </Films>
      <Fans />
      <Calculator />
      <StudioLedger />
      <Start />
    </Shell>
  );
}
