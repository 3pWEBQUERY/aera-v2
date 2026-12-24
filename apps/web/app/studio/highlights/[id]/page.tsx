import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { HighlightClips } from '@/components/studio/highlight-clips';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { HighlightRunDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).highlights.title };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadArea(`/studio/highlights/${id}`);
  const run = await serverApi<HighlightRunDetail>(`/creators/me/highlights/${encodeURIComponent(id)}`);
  if (!run) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <HighlightClips run={run} />
    </AreaProvider>
  );
}
