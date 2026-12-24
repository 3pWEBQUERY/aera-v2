import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Avatars } from '@/components/studio/avatars';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { AvatarPackView } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).avatars.title };
}

export default async function Page() {
  // Zuerst der Bereich: Er prüft Anmeldung und Rechte.
  const data = await loadArea('/studio/avatare');
  const packs = await serverApi<{ items: AvatarPackView[] }>('/creators/me/avatar-packs');
  return (
    <AreaProvider data={data}>
      <Avatars packs={packs?.items ?? []} />
    </AreaProvider>
  );
}
