import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { CallOfferEditor } from '@/components/studio/call-offer-editor';
import { CallTimes } from '@/components/studio/call-times';
import { CallDetail, CallOffers, Calls } from '@/components/studio/calls';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadCall, loadCalls, loadCallSettings, loadCallTypes } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.calls };
}

interface Props {
  params: Promise<{ id?: string[] }>;
  searchParams: SearchParams;
}

/** /studio/calls, ein Call darunter, unter /angebote, was Fans buchen können, und unter /zeiten, wann. */
export default async function Page({ params, searchParams }: Props) {
  const [{ id: path = [] }, query] = await Promise.all([params, searchParams]);
  const data = await loadArea(['/studio/calls', ...path].join('/'));
  const [first, second] = path;
  if (path.length > (first === 'angebote' ? 2 : 1)) notFound();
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
        {second ? (
          <CallOfferEditor key={second} offer={offer} />
        ) : (
          <CallOffers offers={offers} open={hours.length > 0} />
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
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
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
