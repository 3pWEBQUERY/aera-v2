import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Start } from '@/components/studio/start';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadScheduled } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.studio };
}

export default async function Page() {
  const data = await loadArea('/studio');
  return (
    <AreaProvider data={data}>
      <Start scheduled={await loadScheduled()} />
    </AreaProvider>
  );
}
