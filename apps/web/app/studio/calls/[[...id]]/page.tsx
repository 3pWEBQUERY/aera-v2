import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { CallOfferEditor } from '@/components/studio/call-offer-editor';
import { CallTimes } from '@/components/studio/call-times';
import { GroupDetail, GroupSessions } from '@/components/studio/group-sessions';
import { GroupEditor } from '@/components/studio/group-editor';
import { CallDetail, CallOffers, Calls } from '@/components/studio/calls';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import {
  loadCall,
  loadCalls,
  loadCallSettings,
  loadCallTypes,
  loadSeats,
  loadSession,
  loadSessions,
} from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.calls };
}

interface Props {
  params: Promise<{ id?: string[] }>;
  searchParams: SearchParams;
}

/** /studio/calls, ein Call darunter, unter /angebote, was Fans buchen können, unter /zeiten, wann, und unter /gruppen die Gruppen-Sessions. */
export default async function Page({ params, searchParams }: Props) {
  const [{ id: path = [] }, query] = await Promise.all([params, searchParams]);
  const data = await loadArea(['/studio/calls', ...path].join('/'));
  const [first, second, third] = path;
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  if (path.length > ({ angebote: 2, gruppen: 3 }[first!] ?? 1)) notFound();
  if (first === 'zeiten') {
    return (
      <AreaProvider data={data}>
        <CallTimes settings={await loadCallSettings()} />
      </AreaProvider>
    );
  }
  if (first === 'angebote') {
    const [offers, { hours }] = await Promise.all([loadCallTypes(), loadCallSettings()]);
    const offer = offers.find(({ id }) => id === second);
    if (second && second !== 'neu' && !offer) notFound();
    return (
      <AreaProvider data={data}>
        {offer ? (
          <CallOfferEditor key={offer.id} offer={offer} />
        ) : (
          <CallOffers offers={offers} create={second === 'neu'} open={hours.length > 0} />
        )}
      </AreaProvider>
    );
  }
  if (first === 'gruppen') {
    if (third && third !== 'bearbeiten') notFound();
    if (!second) {
      const [open, done] = await Promise.all([loadSessions('open'), loadSessions('done', cursor)]);
      return (
        <AreaProvider data={data}>
          <GroupSessions
            open={open.items}
            done={done.items}
            older={done.next_cursor}
            paged={cursor !== undefined}
          />
        </AreaProvider>
      );
    }
    if (second === 'neu') {
      if (third) notFound();
      return (
        <AreaProvider data={data}>
          <GroupEditor />
        </AreaProvider>
      );
    }
    const session = await loadSession(second);
    // Eigene Plätze bei anderen Creatorn stehen im Fan-Bereich.
    if (session.side !== 'creator') notFound();
    const planned = ['draft', 'published'].includes(session.status);
    if (third && !planned) redirect(`/studio/calls/gruppen/${second}`);
    return (
      <AreaProvider data={data}>
        {third ? (
          <GroupEditor key={second} session={session} />
        ) : (
          <GroupDetail session={session} seats={await loadSeats(second)} />
        )}
      </AreaProvider>
    );
  }
  if (first) {
    const call = await loadCall(first);
    // Eigene Käufe bei anderen Creatorn stehen im Fan-Bereich.
    if (!call.fan) notFound();
    return (
      <AreaProvider data={data}>
        <CallDetail call={call} />
      </AreaProvider>
    );
  }
  const [open, done, offers, { hours }] = await Promise.all([
    loadCalls('open'),
    loadCalls('done', cursor),
    loadCallTypes(),
    loadCallSettings(),
  ]);
  return (
    <AreaProvider data={data}>
      <Calls
        open={open.items}
        done={done.items}
        older={done.next_cursor}
        paged={cursor !== undefined}
        offers={offers.length > 0}
        hours={hours.length > 0}
      />
    </AreaProvider>
  );
}
