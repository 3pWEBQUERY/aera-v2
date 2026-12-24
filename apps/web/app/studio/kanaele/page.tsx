import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Channels } from '@/components/studio/channels';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages, serverApi } from '@/lib/server';
import type { Integrations } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).channels.title };
}

/** Nach dem Verknüpfen führt die API mit `verknuepft` oder `fehler` hierher zurück. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const data = await loadArea('/studio/kanaele');
  const [channels, { verknuepft, fehler }] = await Promise.all([
    serverApi<Integrations>('/integrations'),
    searchParams,
  ]);
  return (
    <AreaProvider data={data}>
      <Channels
        platforms={channels?.platforms ?? []}
        items={channels?.items ?? []}
        linked={typeof verknuepft === 'string' ? verknuepft : undefined}
        failure={typeof fehler === 'string' ? fehler : undefined}
      />
    </AreaProvider>
  );
}
