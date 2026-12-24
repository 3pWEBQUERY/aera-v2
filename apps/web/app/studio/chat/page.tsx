import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Forums } from '@/components/studio/forums';
import { loadCommunityArea } from '@/lib/community-area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.chat };
}

export default async function Page() {
  const { data, view } = await loadCommunityArea('chat');
  return (
    <AreaProvider data={data}>
      <Forums {...view} />
    </AreaProvider>
  );
}
