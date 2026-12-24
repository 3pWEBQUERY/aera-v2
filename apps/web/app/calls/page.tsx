import type { Metadata } from 'next';
import { CallLists } from '@/components/calls/parts';
import { FanShell } from '@/components/fan-shell';
import { Icon } from '@/components/icons';
import type { SearchParams } from '@/lib/paths';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Call, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.calls };
}

/** Gebuchte Video-Calls eines Fans (D-7). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor: given } = await searchParams;
  const cursor = typeof given === 'string' ? given : undefined;
  const user = await requireUser('/calls');
  const load = (query: Record<string, string>) =>
    serverApi<ApiPage<Call>>(`/bookings?${new URLSearchParams({ as: 'fan', ...query })}`);
  const [{ calls: t }, open, done] = await Promise.all([
    getMessages(),
    load({ state: 'open' }),
    load({ state: 'done', limit: '20', ...(cursor && { cursor }) }),
  ]);
  const none = !cursor && !open?.items.length && !done?.items.length;
  return (
    <FanShell view="calls" user={user}>
      {none ? (
        <div className="blank">
          <Icon name="camera" size={26} />
          <span>
            <strong>{t.fan.none}</strong>
            <small>{t.fan.noneText}</small>
          </span>
        </div>
      ) : (
        <CallLists
          open={open?.items ?? []}
          done={done?.items ?? []}
          paged={cursor !== undefined}
          older={done?.next_cursor ?? null}
          side="fan"
          zone={user.time_zone}
          path="/calls"
        />
      )}
    </FanShell>
  );
}
