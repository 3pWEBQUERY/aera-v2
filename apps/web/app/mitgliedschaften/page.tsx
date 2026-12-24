import type { Metadata } from 'next';
import { FanDiscord } from '@/components/fan-discord';
import { FanShell } from '@/components/fan-shell';
import { Memberships } from '@/components/memberships';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { SearchParams } from '@/lib/paths';
import type { Page as ApiPage, MyDiscord, Subscription } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.memberships };
}

/** Mitgliedschaften pausieren, wechseln und kündigen (F-5, B-2, B-3). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser('/mitgliedschaften');
  const [list, servers, { discord }] = await Promise.all([
    serverApi<ApiPage<Subscription>>('/subscriptions?limit=100'),
    serverApi<MyDiscord>('/me/discord'),
    searchParams,
  ]);
  return (
    <FanShell view="memberships" user={user}>
      <Memberships items={list?.items ?? []} timeZone={user.time_zone} now={Date.now()} />
      {servers && <FanDiscord {...servers} result={typeof discord === 'string' ? discord : undefined} />}
    </FanShell>
  );
}
