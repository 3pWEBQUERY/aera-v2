import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { PatreonImport } from '@/components/studio/patreon-import';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { ImportMember, Migration, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.import };
}

export default async function Page() {
  const data = await loadArea('/studio/umzug');
  const imports = await serverApi<{ items: Migration[] }>('/imports');
  if (!imports) notFound();
  const [first = null] = imports.items;
  const members = first && (await serverApi<ApiPage<ImportMember>>(`/imports/${first.id}/members?limit=100`));
  return (
    <AreaProvider data={data}>
      <PatreonImport first={first} members={members} />
    </AreaProvider>
  );
}
