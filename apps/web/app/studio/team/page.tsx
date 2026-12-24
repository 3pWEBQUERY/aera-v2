import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Team } from '@/components/studio/team';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadTeam } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.team };
}

export default async function Page() {
  const data = await loadArea('/studio/team');
  return (
    <AreaProvider data={data}>
      <Team team={await loadTeam()} />
    </AreaProvider>
  );
}
