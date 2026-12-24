import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CheckoutProvider } from '@/components/checkout/context';
import { SitePost } from '@/components/site';
import { StructuredData } from '@/components/structured-data';
import { Visit } from '@/components/visit';
import { stripeKey, webOrigin } from '@/lib/config';
import { postData, postMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser, serverApi } from '@/lib/server';
import { checkoutSite, loadCollections, loadComments, loadPosts, loadSite, siteLinks } from '@/lib/site';
import type { ReadingItem } from '@/lib/types';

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
    links: await siteLinks(handle),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, post } = await load(params);
  return postMetadata(page, post, page.url, `${page.url}/beitrag/${post.slug}`);
}

export default async function Page({ params }: Props) {
  const [t, locale, data] = await Promise.all([getMessages(), getLocale(), load(params)]);
  const { id, has_access, comments_enabled } = data.post;
  const user = await getUser();
  const [comments, reading] = await Promise.all([
    has_access && (comments_enabled || user) ? loadComments(id) : null,
    has_access && user && !user.mfa_required
      ? serverApi<{ items: ReadingItem[] }>(`/library/reading-list?post_id=${id}`)
      : null,
  ]);
  return (
    <main id="inhalt">
      <Visit handle={data.page.creator.handle} postId={data.post.id} />
      <StructuredData
        data={postData(data.page, data.post, data.page.url, `${data.page.url}/beitrag/${data.post.slug}`)}
      />
      <CheckoutProvider
        creator={{ id: data.page.creator.id, handle: data.page.creator.handle, name: data.page.creator.name }}
        stripeKey={stripeKey()}
        origin={webOrigin()}
        color={data.page.theme.accent_color}
        elsewhere={await checkoutSite(data.page.creator.handle)}
      >
        <SitePost
          {...data}
          comments={comments}
          saved={Boolean(reading?.items.length)}
          signedIn={user !== null}
          t={t}
          locale={locale}
        />
      </CheckoutProvider>
    </main>
  );
}
