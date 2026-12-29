import { CURRENCIES } from '@aera/core/onboarding';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { deskQuery, sponsorBooking, type CampaignDetail } from '@aera/core/market';
import { serverApi } from '@/lib/server';
import { Brand } from '@/components/brand';
import { RequestOrder } from '@/components/requests/request-form';
import { stripeKey, webOrigin } from '@/lib/config';
import { getMessages, requireUser } from '@/lib/server';
import { loadSite, siteLinks } from '@/lib/site';

interface Props {
  searchParams: Promise<{ waehrung?: string; kampagne?: string; beitrag?: string; monat?: string }>;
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
  const query = new URLSearchParams();
  if (preferred) query.set('waehrung', preferred);
  const target = deskQuery.safeParse({ campaign: params.kampagne, thread: params.beitrag });
  const intent = sponsorBooking.safeParse({ proposal: params.beitrag, period: Number(params.monat) });
  const linked = params.beitrag !== undefined || params.monat !== undefined || params.kampagne !== undefined;
  if (linked) {
    if (!preferred || !intent.success || !target.success || !target.data.campaign) notFound();
    query.set('kampagne', target.data.campaign);
    query.set('beitrag', intent.data.proposal);
    query.set('monat', String(intent.data.period));
  }
  const user = await requireUser(`/anfragen/neu/${handle}/${typeId}` + (query.size ? '?' + query : ''));
  let booking;
  if (linked && target.success && intent.success) {
    if (user.team) notFound();
    const { proposal, period } = intent.data;
    const detail = await serverApi<CampaignDetail>(
      '/me/partnerships?campaign=' + target.data.campaign + '&thread=' + proposal,
    );
    const p = detail?.proposals.find((p) => p.id === proposal);
    if (
      !detail?.owner ||
      detail.row.currency !== preferred ||
      !p?.current ||
      !p.bookable ||
      p.handle !== handle ||
      p.package_id !== typeId ||
      period !== (p.order ? p.followups.length + 2 : 1)
    )
      notFound();
    booking = { intent: intent.data, campaign: detail.row.id, title: detail.row.title };
  }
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
            booking={booking}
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
