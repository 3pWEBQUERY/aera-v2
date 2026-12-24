import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { CallOrder } from '@/components/calls/call-order';
import { stripeKey, webOrigin } from '@/lib/config';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';
import type { CallSlots } from '@/lib/types';

interface Props {
  params: Promise<{ handle: string; typeId: string }>;
}

async function find({ params }: Props) {
  const { handle, typeId } = await params;
  const { creator, call_offers } = await loadSite(handle);
  return { creator, offer: call_offers.find(({ id }) => id === typeId) };
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { offer } = await find(props);
  return { title: offer?.title ?? (await getMessages()).calls.fan.gone };
}

/** Video-Call buchen. Läuft auf der Hauptdomain, denn nur dort ist man angemeldet. */
export default async function Page(props: Props) {
  const { handle, typeId } = await props.params;
  const user = await requireUser(`/calls/neu/${handle}/${typeId}`);
  const { creator, offer } = await find(props);
  if (user.creator_id === creator.id) redirect('/studio/calls');
  const { home } = await siteLinks(creator.handle);
  const { calls, requests } = await getMessages();
  const t = requests.fan;
  const free = offer && (await serverApi<CallSlots>(`/booking-types/${offer.id}/slots`));
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        {offer && free ? (
          <CallOrder
            creator={creator}
            offer={offer}
            free={free}
            zone={user.time_zone}
            zoneFixed={user.creator_id !== null}
            home={home}
            named={Boolean(user.display_name)}
            stripeKey={stripeKey()}
            origin={webOrigin()}
          />
        ) : (
          <section className="panel">
            <div className="inner">
              <h1>{calls.fan.gone}</h1>
              <p>{t.goneText(creator.name)}</p>
              <div className="actions start">
                <a className="btn" href={home}>
                  {t.toPage(creator.name)}
                </a>
              </div>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
