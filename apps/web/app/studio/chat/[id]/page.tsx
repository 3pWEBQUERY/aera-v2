import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { ForumForm } from '@/components/studio/forum-form';
import { loadArea } from '@/lib/area';
import { loadForumSettings } from '@/lib/forum';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.chat };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, forums] = await Promise.all([loadArea(`/studio.chat/${id}`), loadForumSettings('chat')]);
  return (
    <AreaProvider data={data}>
      <ForumForm kind="chat" forum={forums.find((forum) => forum.id === id) ?? notFound()} />
    </AreaProvider>
  );
}
