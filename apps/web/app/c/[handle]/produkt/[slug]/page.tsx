import type { Metadata } from 'next';
import { SiteProduct } from '@/components/site';
import { imagePath } from '@/lib/images';
import { getLocale, getMessages } from '@/lib/server';
import { loadProduct, loadSite, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, product] = await Promise.all([loadSite(handle), loadProduct(handle, slug)]);
  return { page, product, links: siteLinks(handle) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, product, links } = await load(params);
  const url = links.product(product.slug);
  const description = product.description?.slice(0, 160);
  return {
    title: { absolute: `${product.name} · ${page.creator.name}` },
    description,
    alternates: { canonical: url },
    openGraph: {
      title: product.name,
      description,
      url,
      images: product.cover ? [new URL(imagePath(product.cover), url).href] : [],
    },
  };
}

export default async function Page({ params }: Props) {
  const [t, locale, data] = await Promise.all([getMessages(), getLocale(), load(params)]);
  return (
    <main id="inhalt">
      <SiteProduct {...data} t={t} locale={locale} />
    </main>
  );
}
