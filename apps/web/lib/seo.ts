import 'server-only';
import type { Metadata } from 'next';
import { imagePath, mediaPath } from './images';
import type { ApiImage, LinkPage, PostView, PublicPage, SitePage } from './types';

type Head = Pick<PublicPage, 'creator' | 'theme'> & { page: SitePage | LinkPage };

/** Bild, das beim Teilen erscheint: das eigene, sonst das Titelbild, sonst eine Karte mit dem Namen. */
function shareImage({ creator, page }: Head, home: string, card = '') {
  const image: ApiImage | null = page.og_image ?? creator.cover;
  return image
    ? { url: new URL(mediaPath(image.media_id, 'og_image'), home).href, alt: image.alt ?? creator.name }
    : { url: `${home}/vorschaubild${card}`, width: 1200, height: 630, alt: creator.name };
}

/** Titel, Beschreibung, Vorschau beim Teilen und Symbol im Browser für eine Seite eines Creators (S-6). */
export function siteMetadata(head: Head, home: string, url: string): Metadata {
  const { creator, theme, page } = head;
  const title = page.seo_title ?? creator.name;
  const description = page.seo_description ?? creator.bio ?? undefined;
  const icon = creator.avatar ?? theme.logo;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    ...(icon && { icons: { icon: mediaPath(icon.media_id, 'thumbnail') } }),
    openGraph: {
      type: 'website',
      siteName: creator.name,
      title,
      description,
      url,
      images: [shareImage(head, home)],
    },
    twitter: { card: 'summary_large_image' },
  };
}

/** Anfang des frei lesbaren Textes. Gesperrtes liefert die API hier gar nicht. */
function excerpt(post: PostView) {
  const text = post.blocks
    .map((block) => block.content.text ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 160 ? `${text.slice(0, 159).replace(/\s\S*$/, '')} …` : text || undefined;
}

export function postMetadata(head: Head, post: PostView, home: string, url: string): Metadata {
  const { creator } = head;
  const base = siteMetadata(head, home, url);
  const description = excerpt(post) ?? base.description ?? undefined;
  const own = post.media.find((media) => media.kind === 'image');
  const images = own
    ? [{ url: new URL(mediaPath(own.id, 'og_image'), home).href, alt: own.alt_text ?? post.title }]
    : [shareImage(head, home, `?beitrag=${encodeURIComponent(post.slug)}`)];
  return {
    ...base,
    title: { absolute: `${post.title} · ${creator.name}` },
    description,
    openGraph: {
      type: 'article',
      siteName: creator.name,
      title: post.title,
      description,
      url,
      images,
      publishedTime: post.published_at,
      authors: [home],
    },
  };
}

const person = ({ creator }: Head, home: string) => ({
  '@type': 'Person',
  '@id': `${home}#creator`,
  name: creator.name,
  url: home,
  ...(creator.bio && { description: creator.bio }),
  ...(creator.avatar && { image: new URL(imagePath(creator.avatar), home).href }),
});

/** Strukturierte Daten nach schema.org. */
export const siteData = (head: Head, home: string) => ({
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  url: home,
  mainEntity: person(head, home),
});
export const postData = (head: Head, post: PostView, home: string, url: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  url,
  mainEntityOfPage: url,
  datePublished: post.published_at,
  author: person(head, home),
  isAccessibleForFree: !post.locked,
  // So erkennen Suchmaschinen eine Paywall und halten sie nicht für versteckten Text.
  ...(post.locked && {
    hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.locked' },
  }),
});
