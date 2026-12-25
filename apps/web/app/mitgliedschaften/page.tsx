import type { Metadata } from 'next';
import { FanDiscord } from '@/components/fan-discord';
import { FanEmpty } from '@/components/fan-hero';
import { FollowedPlans } from '@/components/followed-plans';
import { FanShell } from '@/components/fan-shell';
import { Memberships } from '@/components/memberships';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { SearchParams } from '@/lib/paths';
import type { Page as ApiPage, LibraryCreator, MyDiscord, Subscription } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.memberships };
}

/** Mitgliedschaften pausieren, wechseln und kündigen (F-5, B-2, B-3). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser('/mitgliedschaften');
  const [list, servers, follows, t, { discord, seite }] = await Promise.all([
    serverApi<ApiPage<Subscription>>('/subscriptions?limit=100'),
    serverApi<MyDiscord>('/me/discord'),
    serverApi<{ items: LibraryCreator[] }>('/library/creators'),
    getMessages(),
    searchParams,
  ]);
  const items = list?.items ?? [];
  // Auch bei pausierten Abos und offenen Rechnungen keinen zweiten Abschluss anbieten.
  const subscribed = new Set(
    items.filter((item) => item.status !== 'canceled').map((item) => item.creator.id),
  );
  const creators = (follows?.items ?? []).filter(
    (c) => (c.following || c.membership) && !subscribed.has(c.id),
  );
  return (
    <FanShell view="memberships" user={user} intro={t.fanIntro.memberships}>
      {!items.length && !creators.length && (
        <FanEmpty
          icon="card"
          title={t.memberships.empty}
          description={t.memberships.emptyText}
          discover={t.member.discover}
        />
      )}
      {items.length > 0 && <Memberships items={items} timeZone={user.time_zone} now={Date.now()} />}
      {creators.length > 0 && (
        <FollowedPlans creators={creators} page={typeof seite === 'string' ? Number(seite) : 1} />
      )}
      {servers && <FanDiscord {...servers} result={typeof discord === 'string' ? discord : undefined} />}
    </FanShell>
  );
}
