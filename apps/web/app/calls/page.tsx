import type { Metadata } from 'next';
import { GroupLists } from '@/components/calls/group-lists';
import { CallLists } from '@/components/calls/parts';
import { FanEmpty } from '@/components/fan-hero';
import { FanShell } from '@/components/fan-shell';
import type { SearchParams } from '@/lib/paths';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Call, GroupSession, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).library.calls };
}

/** Gebuchte Video-Calls (D-7) und Plätze in Gruppen-Sessions (D-8) eines Fans. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { cursor: given, gruppen } = await searchParams;
  const text = (value: typeof given) => (typeof value === 'string' ? value : undefined);
  const [cursor, groupCursor] = [text(given), text(gruppen)];
  const user = await requireUser('/calls');
  const load = (query: Record<string, string>) =>
    serverApi<ApiPage<Call>>(`/bookings?${new URLSearchParams({ as: 'fan', ...query })}`);
  const loadGroups = (query: Record<string, string>) =>
    serverApi<ApiPage<GroupSession>>(`/group-sessions?${new URLSearchParams(query)}`);
  const [messages, open, done, groupsOpen, groupsDone] = await Promise.all([
    getMessages(),
    load({ state: 'open' }),
    load({ state: 'done', limit: '20', ...(cursor && { cursor }) }),
    loadGroups({ state: 'open' }),
    loadGroups({ state: 'done', limit: '20', ...(groupCursor && { cursor: groupCursor }) }),
  ]);
  const t = messages.calls;
  const calls = Boolean(open?.items.length || done?.items.length);
  const groups = Boolean(groupsOpen?.items.length || groupsDone?.items.length);
  const none = !cursor && !groupCursor && !calls && !groups;
  return (
    <FanShell view="calls" user={user} intro={messages.fanIntro.calls}>
      {none ? (
        <FanEmpty
          icon="camera"
          title={t.fan.none}
          description={t.fan.noneText}
          discover={messages.member.discover}
        />
      ) : (
        // Wer in einer der beiden Listen blättert, sieht nur diese.
        <>
          {!groupCursor && (cursor || calls) && (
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
          {!cursor && (groupCursor || groups) && (
            <GroupLists
              open={groupsOpen?.items ?? []}
              done={groupsDone?.items ?? []}
              paged={groupCursor !== undefined}
              older={groupsDone?.next_cursor ?? null}
              zone={user.time_zone}
              path="/calls"
              param="gruppen"
            />
          )}
        </>
      )}
    </FanShell>
  );
}
