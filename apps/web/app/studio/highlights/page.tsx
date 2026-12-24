import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Highlights } from '@/components/studio/highlights';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { HighlightOverview, HighlightSource } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).highlights.title };
}

export default async function Page() {
  const data = await loadArea('/studio/highlights');
  const [overview, sources] = await Promise.all([
    serverApi<HighlightOverview>('/creators/me/highlights'),
    serverApi<{ items: HighlightSource[] }>('/creators/me/highlight-sources'),
  ]);
  if (!overview || !sources) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Highlights overview={overview} sources={sources.items} />
    </AreaProvider>
  );
}
