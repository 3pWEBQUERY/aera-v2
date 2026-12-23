import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LinkSite } from '@/components/link-site';
import { Visit } from '@/components/visit';
import { siteMetadata } from '@/lib/seo';
import { getLocale, getMessages, getUser } from '@/lib/server';
import { loadLinkPage, loadPosts, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadLinkPage((await params).handle);
  return siteMetadata(page, page.url, `${page.url}/links`);
}

/** Link-Seite eines Creators unter name.<domain>/links oder auf der kurzen Domain (S-5). */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  const page = await loadLinkPage(handle);
  if (page.page.settings.redirect_url) redirect(page.page.settings.redirect_url);
  const [t, locale, posts, user] = await Promise.all([
    getMessages(),
    getLocale(),
    loadPosts(handle, 'limit=3'),
    getUser(),
  ]);
  return (
    <main id="inhalt">
      <Visit handle={handle} page="links" />
      <LinkSite
        page={page}
        posts={posts.items}
        t={t}
        locale={locale}
        links={await siteLinks(handle)}
        signedIn={user !== null}
      />
    </main>
  );
}
