import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { RequestOfferEditor } from '@/components/studio/request-offer-editor';
import { RequestDetail, RequestOffers, Requests } from '@/components/studio/requests';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadRequest, loadRequests, loadRequestTypes } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.requests };
}

interface Props {
  params: Promise<{ id?: string[] }>;
  searchParams: SearchParams;
}

/** /studio/anfragen, eine Anfrage darunter, und unter /angebote, was Fans bestellen können. */
export default async function Page({ params, searchParams }: Props) {
  const [{ id: path = [] }, query] = await Promise.all([params, searchParams]);
  const data = await loadArea(['/studio/anfragen', ...path].join('/'));
  const [first, second] = path;
  if (path.length > (first === 'angebote' ? 2 : 1)) notFound();
  if (first === 'angebote') {
    const offers = await loadRequestTypes();
    const offer = offers.find(({ id }) => id === second);
    if (second && second !== 'neu' && !offer) notFound();
    return (
      <AreaProvider data={data}>
        {offer ? (
          <RequestOfferEditor key={offer.id} offer={offer} />
        ) : (
          <RequestOffers
            offers={offers}
            create={second === 'neu'}
            sponsor={second === 'neu' && query.art === 'sponsoring'}
          />
        )}
      </AreaProvider>
    );
  }
  if (first) {
    const request = await loadRequest(first);
    // Eigene Käufe bei anderen Creatorn stehen im Fan-Bereich.
    if (!request.fan) notFound();
    return (
      <AreaProvider data={data}>
        <RequestDetail request={request} />
      </AreaProvider>
    );
  }
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const [open, done, offers] = await Promise.all([
    loadRequests('open'),
    loadRequests('done', cursor),
    data.user.team ? [] : loadRequestTypes(),
  ]);
  return (
    <AreaProvider data={data}>
      <Requests
        open={open.items}
        done={done.items}
        older={done.next_cursor}
        paged={cursor !== undefined}
        offers={offers.length > 0}
      />
    </AreaProvider>
  );
}
