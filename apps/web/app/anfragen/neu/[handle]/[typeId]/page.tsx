import { CURRENCIES } from '@aera/core/onboarding';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { RequestOrder } from '@/components/requests/request-form';
import { stripeKey, webOrigin } from '@/lib/config';
import { getMessages, requireUser } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';

interface Props {
  searchParams: Promise<{ waehrung?: string }>;
  params: Promise<{ handle: string; typeId: string }>;
}

async function find({ params }: Props) {
  const { handle, typeId } = await params;
  const { creator, request_offers } = await loadSite(handle);
  return { creator, offer: request_offers.find(({ id }) => id === typeId) };
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { offer } = await find(props);
  return { title: offer?.title ?? (await getMessages()).requests.fan.gone };
}

/** Wunsch-Anfrage bestellen. Läuft auf der Hauptdomain, denn nur dort ist man angemeldet. */
export default async function Page(props: Props) {
  const { handle, typeId } = await props.params;
  const params = await props.searchParams;
  const preferred = CURRENCIES.find((c) => c === params.waehrung);
  const user = await requireUser(
    `/anfragen/neu/${handle}/${typeId}` + (preferred ? '?waehrung=' + preferred : ''),
  );
  const { creator, offer } = await find(props);
  if (user.creator_id === creator.id) redirect('/studio/anfragen');
  const { home } = await siteLinks(creator.handle);
  const t = (await getMessages()).requests.fan;
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        {offer && (!preferred || offer.prices.some((p) => p.currency === preferred)) ? (
          <RequestOrder
            creator={creator}
            offer={offer}
            currency={preferred}
            home={home}
            named={Boolean(user.display_name)}
            stripeKey={stripeKey()}
            origin={webOrigin()}
          />
        ) : (
          <section className="panel">
            <div className="inner">
              <h1>{t.gone}</h1>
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
