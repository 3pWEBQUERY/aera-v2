import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { PostDisplaySettings } from '@/components/studio/post-display';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).postDisplay.title };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/beitragsansicht')}>
      <PostDisplaySettings />
    </AreaProvider>
  );
}
