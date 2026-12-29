import type { AssistantReport } from '@aera/core/assistant';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { CreatorAssistant } from '@/components/studio/assistant';
import { loadArea } from '@/lib/area';
import { textParam, type SearchParams } from '@/lib/paths';
import { getMessages, serverApi } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.assistant };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const data = await loadArea('/studio/assistent');
  const report = await serverApi<AssistantReport>('/studio/assistant');
  if (!report) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <CreatorAssistant
        report={report}
        initial={textParam((await searchParams).format)}
        key={data.creator.id}
      />
    </AreaProvider>
  );
}
