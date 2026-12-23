import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Search } from '@/components/studio/search';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.seo };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/suche')}>
      <Search />
    </AreaProvider>
  );
}
