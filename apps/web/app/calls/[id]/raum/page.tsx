import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VideoRoom } from '@/components/calls/video-room';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Call } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).calls.enter };
}

/** Video-Raum für beide Seiten eines Calls (D-7). Nur diese Seite darf Kamera und Mikrofon benutzen, siehe next.config.ts. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/calls/${id}/raum`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const call = await serverApi<Call>(`/bookings/${id}`);
  if (!call) notFound();
  return <VideoRoom call={call} zone={user.time_zone} />;
}
