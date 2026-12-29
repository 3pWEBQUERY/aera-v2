import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { OfferTests } from '@/components/studio/offer-tests';
import { loadArea } from '@/lib/area';
import type { OfferTestsData } from '@/lib/offer-tests';
import { getLocale, serverApi } from '@/lib/server';
import { offerTests } from '@/messages/offer-tests';

export async function generateMetadata(): Promise<Metadata> {
  return { title: offerTests[await getLocale()].title };
}

export default async function Page() {
  const data = await loadArea('/studio/angebote/tests');
  const first = await serverApi<OfferTestsData>('/offer-tests');
  if (!first) notFound();
  return (
    <AreaProvider data={data}>
      <OfferTests first={first} />
    </AreaProvider>
  );
}
