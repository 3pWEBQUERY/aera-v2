import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Retention } from '@/components/studio/retention';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type {
  LoyaltyRule,
  Page as ApiPage,
  PostDraft,
  RetentionOffers,
  WelcomeFlow,
  WinBackStep,
} from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.keep };
}

export default async function Page() {
  const data = await loadArea('/studio/bindung');
  const [welcome, offers, winBack, loyalty, posts] = await Promise.all([
    serverApi<WelcomeFlow>('/retention/welcome'),
    serverApi<RetentionOffers>('/retention/offers'),
    serverApi<{ steps: WinBackStep[] }>('/retention/win-back'),
    serverApi<{ rules: LoyaltyRule[] }>('/retention/loyalty'),
    serverApi<ApiPage<PostDraft>>('/posts?status=published&limit=100'),
  ]);
  if (!welcome || !offers || !winBack || !loyalty || !posts) notFound();
  return (
    <AreaProvider data={data}>
      <Retention
        welcome={welcome}
        offers={offers}
        winBack={winBack.steps}
        loyalty={loyalty.rules}
        posts={posts.items}
      />
    </AreaProvider>
  );
}
