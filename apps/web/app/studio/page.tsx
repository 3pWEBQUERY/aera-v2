import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Studio } from '@/components/area/studio';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.studio };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio')}>
      <Studio />
    </AreaProvider>
  );
}
