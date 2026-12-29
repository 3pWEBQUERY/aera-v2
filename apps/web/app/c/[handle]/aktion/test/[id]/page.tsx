import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { CheckoutProvider } from '@/components/checkout/context';
import { SiteFrame } from '@/components/site';
import { SiteOfferTest } from '@/components/site-offer-test';
import { stripeKey, webOrigin } from '@/lib/config';
import { getMessages, getUser } from '@/lib/server';
import { checkoutSite, detailLinks, loadSite } from '@/lib/site';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ handle: string; id: string }> }) {
  const { handle, id } = await params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) notFound();
  const [page, links, t, user, elsewhere] = await Promise.all([
    loadSite(handle),
    detailLinks(handle),
    getMessages(),
    getUser(),
    checkoutSite(handle),
  ]);
  const path = '/aktion/test/' + id;
  // Die Zuordnung bleibt ein Host-Cookie. Bei eigenen Domains vor der Einwilligung zur Kasse wechseln.
  if (elsewhere) redirect(elsewhere + path);
  const creator = page.creator;
  return (
    <CheckoutProvider
      creator={{ name: creator.name, handle: creator.handle, id: creator.id }}
      stripeKey={stripeKey()}
      origin={webOrigin()}
      color={page.theme.accent_color}
    >
      <SiteFrame page={page} links={links} t={t} signedIn={user !== null} path={path}>
        <SiteOfferTest
          key={id}
          handle={handle}
          id={id}
          home={links.home}
          member={!!creator.membership_tier_id}
        />
      </SiteFrame>
    </CheckoutProvider>
  );
}
