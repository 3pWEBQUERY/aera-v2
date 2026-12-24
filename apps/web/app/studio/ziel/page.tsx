import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Goals } from '@/components/studio/goals';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { Goal } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).goals.section };
}

export default async function Page() {
  const data = await loadArea('/studio/ziel');
  const list = await serverApi<{ items: Goal[] }>('/funding-goals');
  if (!list) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Goals first={list.items} />
    </AreaProvider>
  );
}
