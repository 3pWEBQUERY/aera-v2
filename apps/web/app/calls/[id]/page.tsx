import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { FanCall } from '@/components/calls/fan-call';
import { FanShell } from '@/components/fan-shell';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Call } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.calls };
}

/** Ein Video-Call mit Zeit und Regeln, Ziel der E-Mails an den Fan. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/calls/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const call = await serverApi<Call>(`/bookings/${id}`);
  if (!call) notFound();
  // Mit Angaben zum Fan ist es die Sicht des Creators, und die liegt im Studio.
  if (call.fan) redirect(`/studio/calls/${id}`);
  return (
    <FanShell view="calls" user={user} title={call.title}>
      <FanCall call={call} zone={user.time_zone} />
    </FanShell>
  );
}
