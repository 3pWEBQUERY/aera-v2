import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CheckoutProvider } from '@/components/checkout/context';
import { SitePost } from '@/components/site';
import { stripeKey, webOrigin } from '@/lib/config';
import { getLocale, getMessages } from '@/lib/server';
import { loadCollections, loadPosts, loadSite, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string; slug: string }>;
}
async function load(params: Props['params']) {
  const { handle, slug } = await params;
  const [page, posts, collections] = await Promise.all([
    loadSite(handle),
    loadPosts(handle, `slug=${encodeURIComponent(slug)}`),
    loadCollections(handle),
  ]);
  return {
    page,
    collections: collections.items,
    post: posts.items[0] ?? notFound(),
    links: siteLinks(handle),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, post, links } = await load(params);
  return {
    title: { absolute: `${post.title} · ${page.creator.name}` },
    alternates: { canonical: links.post(post.slug) },
  };
}

export default async function Page({ params }: Props) {
  const [t, locale, data] = await Promise.all([getMessages(), getLocale(), load(params)]);
  return (
    <main id="inhalt">
      <CheckoutProvider
        creator={{ id: data.page.creator.id, handle: data.page.creator.handle, name: data.page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
      >
        <SitePost {...data} t={t} locale={locale} />
      </CheckoutProvider>
    </main>
  );
}
