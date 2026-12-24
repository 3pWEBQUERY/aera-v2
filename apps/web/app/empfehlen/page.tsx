import type { Metadata } from 'next';
import { FanReferrals } from '@/components/fan-referrals';
import { FanShell } from '@/components/fan-shell';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { FanReferral } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.refer };
}

export default async function Page() {
  const user = await requireUser('/empfehlen');
  const list = await serverApi<{ items: FanReferral[] }>('/me/fan-referrals');
  return (
    <FanShell view="refer" user={user}>
      <FanReferrals items={list?.items ?? []} />
    </FanShell>
  );
}
