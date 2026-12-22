import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Offers } from '@/components/studio/offers';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.offers };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/angebote')}>
      <Offers />
    </AreaProvider>
  );
}
