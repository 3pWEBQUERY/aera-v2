import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { GroupRoom } from '@/components/calls/group-room';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { GroupSession } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).calls.enter };
}

/** Video-Raum einer Gruppen-Session für alle Seiten (D-8). Kamera und Mikrofon erlaubt next.config.ts. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/calls/gruppe/${id}/raum`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await serverApi<GroupSession>(`/group-sessions/${id}`);
  if (!session) notFound();
  if (session.side === 'fan' && !session.seat) redirect(`/calls/gruppe/${id}`);
  return <GroupRoom session={session} zone={user.time_zone} />;
}
