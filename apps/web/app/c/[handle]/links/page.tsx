import { linkPageUrl } from '@aera/core/link-page';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LinkSite } from '@/components/link-site';
import { Visit } from '@/components/visit';
import { siteMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { detailLinks, loadLinkPage, loadPosts, siteLinks } from '@/lib/site';

interface Props {
  /** `slug` gibt es nur bei einer weiteren Link-Seite. */
  params: Promise<{ handle: string; slug?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const page = await loadLinkPage(handle, slug);
  return siteMetadata(page, page.url, linkPageUrl(undefined, handle, page.url, slug));
}

/** Link-Seite eines Creators unter name.<domain>/links oder auf der kurzen Domain (S-5). */
export default async function Page({ params }: Props) {
  const { handle, slug } = await params;
  const page = await loadLinkPage(handle, slug);
  if (page.page.settings.redirect_url) redirect(page.page.settings.redirect_url);
  const [t, locale, posts, user, links] = await Promise.all([
    getMessages(),
    getLocale(),
    loadPosts(handle, 'limit=3'),
    getUser(),
    page.page.settings.hide_home || page.theme.layout !== 'banner' ? siteLinks(handle) : detailLinks(handle),
  ]);
  return (
    <>
      <Visit handle={handle} page="links" slug={slug} />
      <LinkSite
        page={page}
        slug={slug}
        posts={posts.items}
        t={t}
        locale={locale}
        links={links}
        signedIn={user !== null}
      />
    </>
  );
}
