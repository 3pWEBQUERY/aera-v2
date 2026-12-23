import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CreatorThread } from '@/components/inbox/creator-inbox';
import { NoTalk } from '@/components/inbox/inbox';
import { loadTalk } from '@/lib/inbox-server';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { MessageTemplate, Page as ApiPage } from '@/lib/types';

interface Props {
  params: Promise<{ id?: string[] }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).inbox.title };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(['/studio/postfach', ...(id ?? [])].join('/'));
  if (!user.creator_id) redirect('/start');
  const [talk, templates] = await Promise.all([
    loadTalk(id),
    serverApi<ApiPage<MessageTemplate>>('/inbox/templates?limit=100'),
  ]);
  if (!talk) return <NoTalk />;
  return <CreatorThread key={talk.conversation.id} {...talk} templates={templates?.items ?? []} />;
}
