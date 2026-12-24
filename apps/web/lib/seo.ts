import 'server-only';
import type { Metadata } from 'next';
import { imagePath, mediaPath } from './images';
import type { CommunityAuthor, ForumComment, ForumThreadPage } from './community';
import type {
  ApiImage,
  BundleView,
  CourseView,
  CampaignView,
  LinkPage,
  PostView,
  ProductView,
  PublicPage,
  SitePage,
} from './types';

type Head = Pick<PublicPage, 'creator' | 'theme' | 'locale' | 'locales'> & { page: SitePage | LinkPage };

/** Bild, das beim Teilen erscheint: das eigene, sonst das Titelbild, sonst eine Karte mit dem Namen. */
function shareImage({ creator, page }: Head, home: string, card = '') {
  const image: ApiImage | null = page.og_image ?? creator.cover;
  return image
    ? { url: new URL(mediaPath(image.media_id, 'og_image'), home).href, alt: image.alt ?? creator.name }
    : { url: `${home}/vorschaubild${card}`, width: 1200, height: 630, alt: creator.name };
}

/**
 * Gibt es die Seite in zwei Sprachen, hat jede ihre eigene Adresse (S-8). Die Adresse ohne Angabe wählt nach dem
 * Browser und ist darum keine von beiden.
 */
function addresses({ locale, locales }: Head, url: string) {
  if (locales.length < 2) return { canonical: url };
  const at = (key: string) => `${url}?sprache=${key}`;
  return {
    canonical: at(locale),
    languages: { ...Object.fromEntries(locales.map((key) => [key, at(key)])), 'x-default': url },
  };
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
    alternates: addresses(head, url),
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

/** Anfang eines Textes, am Wortende gekürzt. */
function shorten(full: string) {
  const text = full.replace(/\s+/g, ' ').trim();
  return text.length > 160 ? `${text.slice(0, 159).replace(/\s\S*$/, '')} …` : text || undefined;
}

/** Anfang des frei lesbaren Textes. Gesperrtes liefert die API hier gar nicht. */
const excerpt = (post: PostView) => shorten(post.blocks.map((block) => block.content.text ?? '').join(' '));

export function postMetadata(head: Head, post: PostView, home: string, url: string): Metadata {
  const { creator } = head;
  const base = siteMetadata(head, home, url);
  const description = excerpt(post) ?? base.description ?? undefined;
  const own = ['image', 'video'].flatMap((kind) => post.media.find((media) => media.kind === kind) ?? [])[0];
  const images = own
    ? [{ url: new URL(mediaPath(own.id, 'og_image'), home).href, alt: own.alt_text ?? post.title }]
    : [shareImage(head, home, `?beitrag=${encodeURIComponent(post.slug)}`)];
  return {
    ...base,
    // Beiträge gibt es nur in einer Sprache.
    alternates: { canonical: url },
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

/** Gilt auch für Bundles und Kurse. Ein Kurs ist nie ausverkauft. */
type Goods = Pick<ProductView | BundleView | CourseView, 'name' | 'description' | 'cover' | 'prices'> & {
  sold_out?: boolean;
};

export function productMetadata(head: Head, product: Goods, home: string, url: string): Metadata {
  const { creator } = head;
  const base = siteMetadata(head, home, url);
  const description = shorten(product.description ?? '') ?? base.description ?? undefined;
  const { cover } = product;
  return {
    ...base,
    title: { absolute: `${product.name} · ${creator.name}` },
    description,
    openGraph: {
      type: 'website',
      siteName: creator.name,
      title: product.name,
      description,
      url,
      images: [
        cover
          ? { url: new URL(mediaPath(cover.media_id, 'og_image'), home).href, alt: cover.alt ?? product.name }
          : shareImage(head, home),
      ],
    },
  };
}

/** Seiten im Forum (FO-17). `hidden` hält Suchtreffer, Filter und Ungeprüftes aus Suchmaschinen heraus. */
export function forumMetadata(
  head: Head,
  home: string,
  {
    title,
    description,
    path,
    image,
    published,
    hidden,
  }: {
    title: string;
    description?: string | null;
    path: string;
    image?: ApiImage | null;
    published?: string;
    hidden?: boolean;
  },
): Metadata {
  const { creator } = head;
  const base = siteMetadata(head, home, home + path);
  const text = shorten(description ?? '');
  return {
    ...base,
    title: { absolute: title.includes(creator.name) ? title : `${title} · ${creator.name}` },
    description: text ?? base.description,
    ...(hidden && { robots: { index: false } }),
    openGraph: {
      siteName: creator.name,
      title,
      description: text ?? base.description ?? undefined,
      url: home + path,
      images: [
        image
          ? { url: new URL(mediaPath(image.media_id, 'og_image'), home).href, alt: image.alt ?? title }
          : shareImage(head, home),
      ],
      ...(published ? { type: 'article', publishedTime: published } : { type: 'website' }),
    },
  };
}

export function campaignMetadata(head: Head, campaign: CampaignView, home: string, url: string): Metadata {
  const base = siteMetadata(head, home, url);
  const description = shorten(campaign.text) ?? base.description ?? undefined;
  const { image, title } = campaign;
  return {
    ...base,
    title: { absolute: `${title} · ${head.creator.name}` },
    description,
    openGraph: {
      type: 'website',
      siteName: head.creator.name,
      title,
      description,
      url,
      images: [
        image
          ? { url: new URL(mediaPath(image.media_id, 'og_image'), home).href, alt: image.alt ?? title }
          : shareImage(head, home),
      ],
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
const words = (blocks: { content: { text: string } }[]) =>
  blocks.map((block) => block.content.text).join('\n');
/** Thema mit den ersten Antworten. Gesperrtes erscheint nur mit seinem Titel (FO-17). */
export function threadData(
  head: Head,
  { thread, forum }: ForumThreadPage,
  comments: ForumComment[],
  home: string,
  url: string,
) {
  const by = (author: CommunityAuthor | null) =>
    author?.role === 'creator'
      ? person(head, home)
      : { '@type': 'Person', name: author?.name || head.creator.name };
  const shown = comments.filter((comment) => comment.status === 'visible' && comment.author);
  return {
    '@context': 'https://schema.org',
    '@type': 'DiscussionForumPosting',
    headline: thread.title,
    url,
    mainEntityOfPage: url,
    datePublished: thread.created_at,
    author: by(thread.author),
    isPartOf: { '@type': 'WebPage', name: forum.name, url: `${home}/forum/${forum.slug}` },
    isAccessibleForFree: !thread.locked,
    ...(thread.locked
      ? { hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.locked' } }
      : {
          text: words(thread.blocks ?? []),
          commentCount: thread.comment_count,
          interactionStatistic: {
            '@type': 'InteractionCounter',
            interactionType: 'https://schema.org/LikeAction',
            userInteractionCount: Math.max(0, thread.score ?? 0),
          },
          comment: shown.map((comment) => ({
            '@type': 'Comment',
            text: words(comment.blocks),
            datePublished: comment.created_at,
            author: by(comment.author),
          })),
        }),
  };
}
export const productData = (head: Head, product: Goods, home: string, url: string) => ({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: product.name,
  url,
  ...(product.description && { description: product.description }),
  ...(product.cover && { image: new URL(imagePath(product.cover), home).href }),
  brand: person(head, home),
  offers: product.prices.map((price) => ({
    '@type': 'Offer',
    url,
    price: price.amount_minor / 100,
    priceCurrency: price.currency,
    availability: `https://schema.org/${product.sold_out ? 'SoldOut' : 'InStock'}`,
  })),
});
