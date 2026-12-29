import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PilotBoard } from '@/components/admin/pilot';
import { loadAdmin, requireStaff } from '@/lib/admin';
import type { PilotGroup } from '@/lib/admin-pilot';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AdminCreatorDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.pilot };
}

function uuid(value: string | string[] | undefined) {
  if (value === undefined) return;
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) notFound();
  return value.toLowerCase();
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const selected = uuid(params.creator);
  const application = uuid(params.anmeldung);
  if (application && !selected) notFound();
  const path = selected ? `/admin/pilot?creator=${selected}` : '/admin/pilot';
  const user = await requireStaff(application ? `${path}&anmeldung=${application}` : path, 'admin');
  const group = await loadAdmin<PilotGroup>('/pilot');
  let candidate = null;
  if (selected && !group.items.some((item) => item.creator_id === selected)) {
    // Ein Link zu einer zurückgezogenen Anmeldung darf nicht zur manuellen Aufnahme werden.
    if (application && !group.applications.some((a) => a.id === application && a.creator_id === selected))
      notFound();
    const { creator } = await loadAdmin<AdminCreatorDetail>(`/creators/${selected}`);
    if (creator.id !== selected) notFound();
    candidate = { id: creator.id, name: creator.name, handle: creator.handle };
  }
  return <PilotBoard user={user} group={group} selected={selected} candidate={candidate} />;
}
