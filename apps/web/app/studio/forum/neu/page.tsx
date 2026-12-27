import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Forums } from '@/components/studio/forums';
import { loadCommunityArea } from '@/lib/community-area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forumStudio.add };
}

export default async function Page() {
  const { data, view } = await loadCommunityArea('forum', true);
  return (
    <AreaProvider data={data}>
      <Forums {...view} create />
    </AreaProvider>
  );
}
