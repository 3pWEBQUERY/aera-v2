import type { Metadata } from 'next';
import { Alerts } from '@/components/alerts/alerts';
import { AreaProvider } from '@/components/area/area';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { AlertEvent, AlertWidget, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).alerts.title };
}

export default async function Page() {
  const data = await loadArea('/studio/stream-alerts');
  const [widgets, events] = await Promise.all([
    serverApi<ApiPage<AlertWidget>>('/alert-widgets?limit=100'),
    serverApi<ApiPage<AlertEvent>>('/alert-events'),
  ]);
  return (
    <AreaProvider data={data}>
      <Alerts widgets={widgets?.items ?? []} events={events ?? { items: [], next_cursor: null }} />
    </AreaProvider>
  );
}
