import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Referrals } from '@/components/studio/referrals';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Referral } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.referral };
}

export default async function Page() {
  const data = await loadArea('/studio/werben');
  const referral = await serverApi<Referral>('/referrals');
  if (!referral) notFound();
  return (
    <AreaProvider data={data}>
      <Referrals referral={referral} />
    </AreaProvider>
  );
}
