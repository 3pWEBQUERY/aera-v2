import type { Metadata } from 'next';
import { CheckoutProvider } from '@/components/checkout/context';
import { SiteCourse } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { productData, productMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { checkoutSite, loadCourse, loadSite, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, course] = await Promise.all([loadSite(handle), loadCourse(handle, slug)]);
  return { page, course, links: await siteLinks(handle) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, course } = await load(params);
  return productMetadata(page, course, page.url, `${page.url}/kurs/${course.slug}`);
}

export default async function Page({ params }: Props) {
  const [t, locale, data, user] = await Promise.all([getMessages(), getLocale(), load(params), getUser()]);
  return (
    <main id="inhalt">
      <Visit handle={data.page.creator.handle} />
      <StructuredData
        data={productData(data.page, data.course, data.page.url, `${data.page.url}/kurs/${data.course.slug}`)}
      />
      <CheckoutProvider
        creator={{ id: data.page.creator.id, handle: data.page.creator.handle, name: data.page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        color={data.page.theme.accent_color}
        elsewhere={await checkoutSite(data.page.creator.handle)}
      >
        <SiteCourse {...data} signedIn={user !== null} t={t} locale={locale} />
      </CheckoutProvider>
    </main>
  );
}
