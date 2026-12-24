import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { FanGroup } from '@/components/calls/fan-group';
import { FanShell } from '@/components/fan-shell';
import { stripeKey, webOrigin } from '@/lib/config';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import { siteLinks } from '@/lib/site';
import type { GroupSession } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).groups.title };
}

/** Eine Gruppen-Session: Platz kaufen oder den eigenen Platz verwalten (D-8). Ziel der Seite und der E-Mails. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/calls/gruppe/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await serverApi<GroupSession>(`/group-sessions/${id}`);
  if (!session) notFound();
  if (session.side === 'creator') redirect(`/studio/calls/gruppen/${id}`);
  const { home } = await siteLinks(session.creator.handle);
  return (
    <FanShell view="calls" user={user} title={session.title}>
      <FanGroup
        session={session}
        zone={user.time_zone}
        named={Boolean(user.display_name)}
        home={home}
        stripeKey={stripeKey()}
        origin={webOrigin()}
      />
    </FanShell>
  );
}
