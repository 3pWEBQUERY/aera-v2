import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Retention } from '@/components/studio/retention';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { RetentionOffers, WelcomeFlow } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.keep };
}

export default async function Page() {
  const data = await loadArea('/studio/bindung');
  const [welcome, offers] = await Promise.all([
    serverApi<WelcomeFlow>('/retention/welcome'),
    serverApi<RetentionOffers>('/retention/offers'),
  ]);
  if (!welcome || !offers) notFound();
  return (
    <AreaProvider data={data}>
      <Retention welcome={welcome} offers={offers} />
    </AreaProvider>
  );
}
