import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { ShortLinks } from '@/components/studio/short-links';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Page as ApiPage, TrackingLink } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.tracking };
}

export default async function Page() {
  const data = await loadArea('/studio/kurzlinks');
  const links = await serverApi<ApiPage<TrackingLink>>('/tracking-links?limit=100');
  if (!links) notFound();
  return (
    <AreaProvider data={data}>
      <ShortLinks first={links} />
    </AreaProvider>
  );
}
