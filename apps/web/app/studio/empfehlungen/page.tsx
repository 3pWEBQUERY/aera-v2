import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Recommendations } from '@/components/studio/recommendations';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { FanReferralProgram, Recommendation } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.recommend };
}

export default async function Page() {
  const data = await loadArea('/studio/empfehlungen');
  const [program, list] = await Promise.all([
    serverApi<FanReferralProgram>('/fan-referral-program'),
    serverApi<{ items: Recommendation[] }>('/recommendations'),
  ]);
  if (!program || !list) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Recommendations program={program} first={list.items} />
    </AreaProvider>
  );
}
