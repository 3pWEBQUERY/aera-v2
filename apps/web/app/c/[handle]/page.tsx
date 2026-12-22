import type { Metadata } from 'next';
import { Site } from '@/components/site';
import { imagePath } from '@/lib/images';
import type { SearchParams } from '@/lib/paths';
import { getLocale, getMessages } from '@/lib/server';
import { loadPosts, loadSite, siteLinks } from '@/lib/site';

interface Props {
  params: Promise<{ handle: string }>;
  searchParams: SearchParams;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { creator, page } = await loadSite((await params).handle);
  const { home } = siteLinks(creator.handle);
  const description = page.seo_description ?? creator.bio ?? undefined;
  return {
    title: { absolute: page.seo_title ?? creator.name },
    description,
    alternates: { canonical: home },
    openGraph: {
      title: creator.name,
      description,
      url: home,
      images: creator.cover ? [new URL(imagePath(creator.cover), home).href] : [],
    },
  };
}

/** Öffentliche Seite eines Creators, erreichbar unter name.<domain> (siehe proxy.ts). */
export default async function Page({ params, searchParams }: Props) {
  const { handle } = await params;
  const { cursor } = await searchParams;
  const [t, locale, page, posts] = await Promise.all([
    getMessages(),
    getLocale(),
    loadSite(handle),
    loadPosts(handle, typeof cursor === 'string' ? `cursor=${encodeURIComponent(cursor)}` : ''),
  ]);
  return (
    <main id="inhalt">
      <Site
        page={page}
        posts={posts.items}
        t={t}
        locale={locale}
        links={siteLinks(handle, posts.next_cursor)}
      />
    </main>
  );
}
