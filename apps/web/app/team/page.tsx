import type { Metadata } from 'next';
import { FanShell } from '@/components/fan-shell';
import { Teams } from '@/components/teams';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { TeamMembership } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).team.teams };
}

/** Einladungen ins Team anderer und Wechsel zwischen den Seiten (ST-9). */
export default async function Page() {
  const user = await requireUser('/team');
  const [t, list] = await Promise.all([getMessages(), serverApi<{ items: TeamMembership[] }>('/me/teams')]);
  return (
    <FanShell view="account" user={user} title={t.team.teams}>
      <Teams user={user} items={list?.items ?? []} />
    </FanShell>
  );
}
