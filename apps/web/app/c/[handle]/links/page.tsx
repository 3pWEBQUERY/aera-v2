import type { Metadata } from 'next';
import { LinkSite } from '@/components/link-site';
import { Visit } from '@/components/visit';
import { siteMetadata } from '@/lib/seo';
import { getMessages, getUser } from '@/lib/server';
import { loadLinkPage, loadPosts, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadLinkPage((await params).handle);
  return siteMetadata(page, page.url, `${page.url}/links`);
}

/** Link-Seite eines Creators unter name.<domain>/links (S-5). */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  const [t, page, posts, user] = await Promise.all([
    getMessages(),
    loadLinkPage(handle),
    loadPosts(handle, 'limit=3'),
    getUser(),
  ]);
  return (
    <main id="inhalt">
      <Visit handle={handle} />
      <LinkSite
        page={page}
        posts={posts.items}
        t={t}
        links={await siteLinks(handle)}
        signedIn={user !== null}
      />
    </main>
  );
}
