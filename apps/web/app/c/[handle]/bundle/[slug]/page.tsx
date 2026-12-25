import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { SiteBundle } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { productData, productMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { checkoutSite, loadBundle, loadSite, detailLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, bundle, links] = await Promise.all([
    loadSite(handle),
    loadBundle(handle, slug),
    detailLinks(handle),
  ]);
  return { page, bundle, links };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, bundle } = await load(params);
  return productMetadata(page, bundle, page.url, `${page.url}/bundle/${bundle.slug}`);
}

export default async function Page({ params }: Props) {
  const [t, locale, data, user] = await Promise.all([getMessages(), getLocale(), load(params), getUser()]);
  return (
    <>
      <Visit handle={data.page.creator.handle} />
      <StructuredData
        data={productData(
          data.page,
          data.bundle,
          data.page.url,
          `${data.page.url}/bundle/${data.bundle.slug}`,
        )}
      />
      <CheckoutProvider
        creator={{ id: data.page.creator.id, handle: data.page.creator.handle, name: data.page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        elsewhere={await checkoutSite(data.page.creator.handle)}
      >
        <SiteBundle {...data} signedIn={user !== null} t={t} locale={locale} />
      </CheckoutProvider>
    </>
  );
}
