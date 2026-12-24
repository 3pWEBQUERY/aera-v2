import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { ForumForm } from '@/components/studio/forum-form';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forumStudio.add };
}

export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/forum/neu')}>
      <ForumForm />
    </AreaProvider>
  );
}
