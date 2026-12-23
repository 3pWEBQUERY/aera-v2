import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Exports } from '@/components/studio/exports';
import { Locked } from '@/components/studio/member-parts';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadExports } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.exports };
}

export default async function Page() {
  const data = await loadArea('/studio/exporte');
  return (
    <AreaProvider data={data}>
      {data.user.mfa_verified ? <Exports exports={await loadExports()} /> : <Locked view="exports" />}
    </AreaProvider>
  );
}
