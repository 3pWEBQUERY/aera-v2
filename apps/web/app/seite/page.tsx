import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { PageEditor } from '@/components/area/page-editor';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import type { ManagedWishlist } from '@/lib/types';
import { getMessages, serverApi } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.title };
}

/** Ziel des Onboardings und Arbeitsfläche des Creators (MB-1 bis MB-9). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { aufgabe, auszahlung } = await searchParams;
  const data = await loadArea('/seite');
  const wishes = data.user.team ? null : await serverApi<ManagedWishlist>('/wishlist');
  // Von Stripe zurück: Das Fenster zeigt den neuen Stand oder führt nochmals hin, falls der Link abgelaufen ist.
  const start = auszahlung ? 'payout_account' : typeof aufgabe === 'string' ? aufgabe : undefined;
  return (
    <AreaProvider data={data} start={start}>
      <PageEditor wishlist={wishes} />
    </AreaProvider>
  );
}
