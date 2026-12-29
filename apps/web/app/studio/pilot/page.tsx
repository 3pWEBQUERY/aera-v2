import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { PilotSignup, type PilotStatus } from '@/components/studio/pilot';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.pilot.title };
}

export default async function Page() {
  const data = await loadArea('/studio/pilot');
  const status = await serverApi<PilotStatus>('/studio/pilot');
  if (!status) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <PilotSignup status={status} />
    </AreaProvider>
  );
}
