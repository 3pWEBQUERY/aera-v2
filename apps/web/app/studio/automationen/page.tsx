import { textParam, type SearchParams } from '@/lib/paths';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Automations } from '@/components/studio/automations';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Automation, StudioChoice } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.automations };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const initial = textParam((await searchParams).anlass);
  const data = await loadArea('/studio/automationen');
  const list = await serverApi<{ items: Automation[]; limit: number; targets?: StudioChoice[] }>(
    '/automations',
  );
  if (!list) notFound();
  return (
    <AreaProvider data={data}>
      <Automations initial={initial} items={list.items} limit={list.limit} targets={list.targets} />
    </AreaProvider>
  );
}
