import type { Metadata } from 'next';
import { FanShell } from '@/components/fan-shell';
import { Memberships } from '@/components/memberships';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Page as ApiPage, Subscription } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.memberships };
}

/** Mitgliedschaften pausieren, wechseln und kündigen (F-5, B-2, B-3). */
export default async function Page() {
  const user = await requireUser('/mitgliedschaften');
  const list = await serverApi<ApiPage<Subscription>>('/subscriptions?limit=100');
  return (
    <FanShell view="memberships" user={user}>
      <Memberships items={list?.items ?? []} timeZone={user.time_zone} now={Date.now()} />
    </FanShell>
  );
}
