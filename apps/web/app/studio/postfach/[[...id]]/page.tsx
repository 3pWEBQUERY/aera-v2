import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CreatorThread } from '@/components/inbox/creator-inbox';
import { NoTalk } from '@/components/inbox/inbox';
import { GroupThread } from '@/components/inbox/group-thread';
import { loadGroup, loadTalk } from '@/lib/inbox-server';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import { may } from '@/lib/team';
import type { ConversationFan, InboxSettings, MessageTemplate, Page as ApiPage } from '@/lib/types';

interface Props {
  params: Promise<{ id?: string[] }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).inbox.title };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(['/studio/postfach', ...(id ?? [])].join('/'));
  if (user.team && !may(user, 'inbox')) redirect('/studio');
  if (!user.team && !user.creator_id) redirect('/start');
  if (id?.[0] === 'gruppe') {
    const group = await loadGroup(id, 'creator');
    return <GroupThread key={group.id} initial={group} zone={user.time_zone} />;
  }
  const [talk, fan, settings, templates] = await Promise.all([
    loadTalk(id),
    id ? serverApi<ConversationFan>(`/conversations/${encodeURIComponent(id[0]!)}/fan`) : null,
    serverApi<InboxSettings>('/inbox/settings'),
    serverApi<ApiPage<MessageTemplate>>('/inbox/templates?limit=100'),
  ]);
  if (!talk) return <NoTalk />;
  return (
    <CreatorThread
      key={talk.conversation.id}
      {...talk}
      fan={fan}
      settings={settings}
      templates={templates?.items ?? []}
    />
  );
}
