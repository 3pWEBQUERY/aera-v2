import type { Metadata } from 'next';
import { FanEmpty } from '@/components/fan-hero';
import { FanShell } from '@/components/fan-shell';
import { RequestLists } from '@/components/requests/parts';
import type { SearchParams } from '@/lib/paths';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Page as ApiPage, WishRequest } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.requests };
}

/** Bestellte Wünsche eines Fans (D-6). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor: given } = await searchParams;
  const cursor = typeof given === 'string' ? given : undefined;
  const user = await requireUser('/anfragen');
  const load = (query: Record<string, string>) =>
    serverApi<ApiPage<WishRequest>>(`/requests?${new URLSearchParams({ as: 'fan', ...query })}`);
  const [t, open, done] = await Promise.all([
    getMessages(),
    load({ state: 'open' }),
    load({ state: 'done', limit: '20', ...(cursor && { cursor }) }),
  ]);
  const none = !cursor && !open?.items.length && !done?.items.length;
  return (
    <FanShell view="requests" user={user} intro={t.fanIntro.requests}>
      {none ? (
        <FanEmpty
          icon="smile"
          title={t.requests.fan.none}
          description={t.requests.fan.noneText}
          discover={t.member.discover}
        />
      ) : (
        <RequestLists
          open={open?.items ?? []}
          done={done?.items ?? []}
          paged={cursor !== undefined}
          older={done?.next_cursor ?? null}
          side="fan"
          zone={user.time_zone}
          path="/anfragen"
        />
      )}
    </FanShell>
  );
}
