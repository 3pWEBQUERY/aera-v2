import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { MemberPage } from '@/components/studio/member';
import { MembersLocked } from '@/components/studio/member-parts';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
import { loadMember } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.people };
}

export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const data = await loadArea(`/studio/mitglieder/${encodeURIComponent(userId)}`);
  return (
    <AreaProvider data={data}>
      {data.user.mfa_verified ? <MemberPage detail={await loadMember(userId)} /> : <MembersLocked />}
    </AreaProvider>
  );
}
