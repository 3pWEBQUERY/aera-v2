import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { SiteCampaign } from '@/components/site-campaign';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { campaignMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { checkoutSite, loadCampaign, loadSite, detailLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, campaign, links] = await Promise.all([
    loadSite(handle),
    loadCampaign(handle, slug),
    detailLinks(handle),
  ]);
  return { page, campaign, links };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, campaign } = await load(params);
  return campaignMetadata(page, campaign, page.url, `${page.url}/aktion/${campaign.slug}`);
}

/** Aktionsseite mit Countdown und Warteliste (W-6). */
export default async function Page({ params }: Props) {
  const [t, locale, data, user] = await Promise.all([getMessages(), getLocale(), load(params), getUser()]);
  const { id, handle, name } = data.page.creator;
  return (
    <>
      <Visit handle={handle} />
      <CheckoutProvider
        creator={{ id, handle, name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        color={data.page.theme.accent_color}
        elsewhere={await checkoutSite(handle)}
      >
        <SiteCampaign {...data} signedIn={user !== null} t={t} locale={locale} />
      </CheckoutProvider>
    </>
  );
}
