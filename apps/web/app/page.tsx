import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Calculator } from '@/components/home/calculator';
import { Films } from '@/components/home/films';
import { Glass } from '@/components/home/glass';
import { Hero } from '@/components/home/hero';
import { Fans, Manifest, Start, StudioLedger, Ways } from '@/components/home/sections';
import { Shell } from '@/components/home/shell';
import { StructuredData } from '@/components/structured-data';
import { webOrigin } from '@/lib/config';
import { platformData, platformMetadata, platformUrls } from '@/lib/platform-seo';
import { getLocale, getMessages, getUser, serverApi } from '@/lib/server';
import type { Page as ResultPage, PlanOffer } from '@/lib/types';

export const viewport: Viewport = { themeColor: '#242333' };

export async function generateMetadata(): Promise<Metadata> {
  const { metaTitle, metaDescription } = (await getMessages()).home;
  return platformMetadata('/', metaTitle, metaDescription);
}

export default async function Page() {
  // Die Startseite bleibt erreichbar, auch wenn die API nicht antwortet.
  const [user, incoming, plans, locale, { home }, urls] = await Promise.all([
    getUser().catch(() => null),
    headers(),
    serverApi<ResultPage<PlanOffer>>('/plans').catch(() => null),
    getLocale(),
    getMessages(),
    platformUrls(webOrigin() + '/'),
  ]);
  return (
    <Shell
      visitor={!user ? 'guest' : user.creator_id || user.team ? 'creator' : 'fan'}
      nonce={incoming.get('x-nonce') ?? undefined}
    >
      <StructuredData data={platformData(locale, home.manifest.text, urls.canonical)} />
      <Films>
        <Hero />
        <Manifest />
        <Ways />
        <Glass />
      </Films>
      <Fans />
      <Calculator offers={plans?.items ?? []} />
      <StudioLedger />
      <Start />
    </Shell>
  );
}
