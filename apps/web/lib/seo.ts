import 'server-only';
import type { Metadata } from 'next';
import { imagePath, mediaPath } from './images';
import { previewRobots, searchPreview, shorten } from './search-preview';
import { languageUrls } from './search-urls';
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

/** Titel, Beschreibung, Vorschau beim Teilen und Symbol im Browser für eine Seite eines Creators (S-6). */
export function siteMetadata(head: Head, home: string, url: string, linkSlug?: string): Metadata {
  const { creator, theme, page } = head;
  const { title, description } = searchPreview(creator, page, linkSlug);
  const alternates = languageUrls(url, head.locale, head.locales);
  const icon = creator.avatar ?? theme.logo;
  return {
    title: { absolute: title },
    description,
    alternates,
    robots: previewRobots,
    ...(icon && { icons: { icon: mediaPath(icon.media_id, 'thumbnail') } }),
    openGraph: {
      type: 'website',
      siteName: creator.name,
      title,
      description,
      url: alternates.canonical,
      images: [shareImage(head, home)],
    },
    twitter: { card: 'summary_large_image' },
  };
}

/** Auch für zahlende Besucher dürfen freigeschaltete Inhalte nicht in die Vorschau gelangen. */
const publicPreview = (post: PostView) => !post.has_access || post.access_reason === 'public';
const excerpt = (post: PostView) =>
  publicPreview(post)
    ? shorten(post.excerpt?.trim() || post.blocks.map((block) => block.content.text ?? '').join(' '))
    : undefined;

function postImage(post: PostView, home: string) {
  if (!publicPreview(post)) return;
  const own =
    post.media.find((media) => media.kind === 'image') ?? post.media.find((media) => media.kind === 'video');
  return own && { url: new URL(mediaPath(own.id, 'og_image'), home).href, alt: own.alt_text ?? post.title };
}

export function postMetadata(head: Head, post: PostView, home: string, url: string): Metadata {
  const { creator } = head;
  const base = siteMetadata(head, home, url);
  const description = excerpt(post) ?? base.description ?? undefined;
  const images = [
    postImage(post, home) ?? shareImage(head, home, `?beitrag=${encodeURIComponent(post.slug)}`),
  ];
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
      url: languageUrls(url, head.locale, head.locales).canonical,
      images: [
        cover
          ? { url: new URL(mediaPath(cover.media_id, 'og_image'), home).href, alt: cover.alt ?? product.name }
          : shareImage(head, home),
      ],
    },
  };
}

/** Inhalte ohne Übersetzungen. `hidden` hält Suchtreffer, Filter und Ungeprüftes aus Suchmaschinen heraus. */
export function detailMetadata(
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
    alternates: { canonical: home + path },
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

export const forumMetadata = detailMetadata;

export function campaignMetadata(head: Head, campaign: CampaignView, home: string): Metadata {
  return detailMetadata(head, home, {
    title: campaign.title,
    description: campaign.text,
    image: campaign.image,
    path: '/aktion/' + campaign.slug,
  });
}

const person = ({ creator }: Head, home: string) => ({
  '@type': 'Person',
  '@id': `${home}#creator`,
  name: creator.name,
  alternateName: '@' + creator.handle,
  url: home,
  ...(creator.bio && { description: creator.bio }),
  ...(creator.avatar && { image: new URL(imagePath(creator.avatar), home).href }),
});

/** Strukturierte Daten nach schema.org. */
export function siteData(head: PublicPage, home: string) {
  const profiles = [...head.theme.social_links, ...head.channels].map((link) => link.url);
  const { title, description } = searchPreview(head.creator, head.page);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    name: title,
    description,
    url: languageUrls(home, head.locale, head.locales).canonical,
    inLanguage: head.locale,
    mainEntity: {
      ...person(head, home),
      ...(profiles.length && { sameAs: [...new Set(profiles)] }),
    },
  };
}
export const postData = (head: Head, post: PostView, home: string, url: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  description: excerpt(post),
  image: postImage(post, home)?.url,
  url,
  mainEntityOfPage: url,
  datePublished: post.published_at,
  author: person(head, home),
  isAccessibleForFree: !post.locked && publicPreview(post),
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
export const productData = (head: Head, product: Goods, home: string, address: string) => {
  const { canonical: url } = languageUrls(address, head.locale, head.locales);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url,
    ...(product.description && { description: product.description }),
    ...(product.cover && { image: new URL(imagePath(product.cover), home).href }),
    brand: { '@type': 'Brand', name: head.creator.name, url: home },
    offers: product.prices.map((price) => ({
      '@type': 'Offer',
      seller: person(head, home),
      url,
      price: price.amount_minor / 100,
      priceCurrency: price.currency,
      availability: `https://schema.org/${product.sold_out ? 'SoldOut' : 'InStock'}`,
    })),
  };
};
