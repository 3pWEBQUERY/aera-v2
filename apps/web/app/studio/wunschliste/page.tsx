import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Shell } from '@/components/studio/shell';
import { WishManager } from '@/components/wishlist/manager';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { ManagedWishlist } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).wishes.title };
}

export default async function Page() {
  const data = await loadArea('/studio/wunschliste');
  if (data.user.team) redirect('/studio');
  const list = await serverApi<ManagedWishlist>('/wishlist');
  if (!list) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Shell view="wishlist">
        <WishManager first={list} />
      </Shell>
    </AreaProvider>
  );
}
