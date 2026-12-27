import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Promos } from '@/components/studio/promos';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, PromoGroups, PromoCode } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).promos.title };
}

export default async function Page() {
  const data = await loadArea('/studio/rabatte');
  const [promos, targets] = await Promise.all([
    serverApi<ApiPage<PromoCode>>('/promo-codes?limit=100'),
    serverApi<PromoGroups>('/promo-codes/targets'),
  ]);
  if (!promos || !targets) notFound();
  return (
    <AreaProvider data={data}>
      <Promos first={promos} targets={targets} />
    </AreaProvider>
  );
}
