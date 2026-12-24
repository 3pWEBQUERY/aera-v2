import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { FanShell } from '@/components/fan-shell';
import { FanRequest } from '@/components/requests/fan-request';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { WishRequest } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.requests };
}

/** Eine Anfrage mit Stand und Fristen, Ziel der E-Mails an den Fan. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/anfragen/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const request = await serverApi<WishRequest>(`/requests/${id}`);
  if (!request) notFound();
  // Mit Angaben zum Fan ist es die Sicht des Creators, und die liegt im Studio.
  if (request.fan) redirect(`/studio/anfragen/${id}`);
  return (
    <FanShell view="requests" user={user} title={request.title}>
      <FanRequest request={request} zone={user.time_zone} />
    </FanShell>
  );
}
