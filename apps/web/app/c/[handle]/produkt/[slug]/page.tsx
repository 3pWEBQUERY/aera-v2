import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { SiteProduct } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { productData, productMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { checkoutSite, loadProduct, loadSite, detailLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, product, links] = await Promise.all([
    loadSite(handle),
    loadProduct(handle, slug),
    detailLinks(handle),
  ]);
  return { page, product, links };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, product } = await load(params);
  return productMetadata(page, product, page.url, `${page.url}/produkt/${product.slug}`);
}

export default async function Page({ params }: Props) {
  const [t, locale, data, user] = await Promise.all([getMessages(), getLocale(), load(params), getUser()]);
  return (
    <>
      <Visit handle={data.page.creator.handle} />
      <StructuredData
        data={productData(
          data.page,
          data.product,
          data.page.url,
          `${data.page.url}/produkt/${data.product.slug}`,
        )}
      />
      <CheckoutProvider
        creator={{ id: data.page.creator.id, handle: data.page.creator.handle, name: data.page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        color={data.page.theme.accent_color}
        elsewhere={await checkoutSite(data.page.creator.handle)}
      >
        <SiteProduct {...data} signedIn={user !== null} t={t} locale={locale} />
      </CheckoutProvider>
    </>
  );
}
