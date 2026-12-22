import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Settings } from '@/components/studio/settings';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.settings };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/einstellungen')}>
      <Settings />
    </AreaProvider>
  );
}
