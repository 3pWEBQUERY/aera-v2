import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Avatars } from '@/components/studio/avatars';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).avatars.title };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/avatare')}>
      <Avatars />
    </AreaProvider>
  );
}
