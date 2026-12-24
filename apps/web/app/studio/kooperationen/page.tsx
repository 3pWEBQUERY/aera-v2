import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Collab } from '@/components/studio/collab';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { BundleOffer, GuestPost, MySplits, Page as List, Split, SplitShare } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.collab };
}

export default async function Page() {
  const data = await loadArea('/studio/kooperationen');
  const [given, mine, offers, hosting, writing, income] = await Promise.all([
    serverApi<{ items: Split[] }>('/splits'),
    serverApi<MySplits>('/me/splits'),
    serverApi<{ items: BundleOffer[] }>('/me/bundle-offers'),
    serverApi<{ items: GuestPost[] }>('/guest-posts'),
    serverApi<{ items: GuestPost[] }>('/me/guest-posts'),
    data.user.mfa_verified ? serverApi<List<SplitShare>>('/me/split-income?limit=50') : null,
  ]);
  if (!given || !mine || !offers || !hosting || !writing) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Collab
        first={given.items}
        mine={mine}
        offers={offers.items}
        hosting={hosting.items}
        writing={writing.items}
        income={income?.items ?? null}
      />
    </AreaProvider>
  );
}
