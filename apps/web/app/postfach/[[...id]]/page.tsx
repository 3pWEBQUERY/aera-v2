import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FanThread } from '@/components/inbox/fan-inbox';
import { NoTalk } from '@/components/inbox/inbox';
import { stripeKey, webOrigin } from '@/lib/config';
import { GroupThread } from '@/components/inbox/group-thread';
import { loadGroup, loadTalk } from '@/lib/inbox-server';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import { siteLinks } from '@/lib/site';
import type { ContactOptions } from '@/lib/types';

interface Props {
  params: Promise<{ id?: string[] }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).inbox.title };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(['/postfach', ...(id ?? [])].join('/'));
  if (id?.[0] === 'gruppe') {
    const group = await loadGroup(id, 'fan');
    return <GroupThread key={group.id} initial={group} zone={user.time_zone} />;
  }
  const talk = await loadTalk(id);
  if (!talk) return <NoTalk />;
  const { creator } = talk.conversation;
  // Das eigene Postfach als Creator liegt im Studio.
  if (creator.id === user.creator_id) notFound();
  const contact = await serverApi<ContactOptions>(`/creators/${creator.handle}/contact`);
  if (!contact) notFound();
  return (
    <FanThread
      key={talk.conversation.id}
      {...talk}
      contact={contact}
      home={(await siteLinks(creator.handle)).home}
      zone={user.time_zone}
      stripeKey={stripeKey()}
      origin={webOrigin()}
    />
  );
}
