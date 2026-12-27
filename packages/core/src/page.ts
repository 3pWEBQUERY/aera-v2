import { z } from 'zod';

/** Regeln für «Mein Bereich», die API und Web gemeinsam nutzen. */

/** Abschnitte der Startseite. Die Link-Seite (S-5) hat eigene Bausteine: link-page.ts. */
export const HOME_SECTIONS = [
  'header',
  'about',
  'offers',
  'shop',
  'courses',
  'posts',
  'events',
  'faq',
] as const;
export type SectionKind = (typeof HOME_SECTIONS)[number];

/** Ansichten der Creator-Seite: Bild neben dem Inhalt, oder breites Titelbild mit Reitern darunter. */
export const PAGE_LAYOUTS = ['split', 'banner'] as const;
export type PageLayout = (typeof PAGE_LAYOUTS)[number];

/** Prozentualer Bildanker und Zoom relativ zum flächenfüllenden Titelbild. */
export const coverCrop = z.strictObject({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  zoom: z.number().int().min(100).max(400),
});
export type CoverCrop = z.infer<typeof coverCrop>;
export const DEFAULT_COVER_CROP: CoverCrop = { x: 50, y: 50, zoom: 100 };

export const TRIAL_TEXT_MAX = 180;
export const TIER_IMAGE_PLACEMENTS = ['top', 'background'] as const;
export type TierImagePlacement = (typeof TIER_IMAGE_PLACEMENTS)[number];

export const BIO_MAX = 160;
export const SECTION_TITLE_MAX = 60;
export const ABOUT_MAX = 4000;
export const FAQ_MAX = 30;
export const EVENTS_MAX = 50;
export const BENEFITS_MAX = 12;
export const BENEFIT_MAX = 80;
export const POST_TITLE_MAX = 120;
export const POST_TEXT_MAX = 50_000;
export const PRODUCT_TEXT_MAX = 2000;
export const PRODUCT_FILES_MAX = 20;
export const LICENSE_KEY_MAX = 200;
/** So viele Lizenzschlüssel nimmt die API auf einmal an. */
export const LICENSE_KEYS_BATCH = 1000;

/** Fehlt der Titel, zeigt die Seite den üblichen in der Sprache der Besucher. */
const title = z.string().trim().max(SECTION_TITLE_MAX).optional();
const question = z.strictObject({
  question: z.string().trim().max(200),
  answer: z.string().trim().max(2000),
});
const event = z.strictObject({ title: z.string().trim().min(1).max(120), date: z.iso.date() });
export type Question = z.infer<typeof question>;
export type PageEvent = z.infer<typeof event>;

/** Ohne Menü folgt die Navigation wie bisher den Abschnitten. Eine leere Liste blendet sie aus. */
export const MENU_TARGETS = [
  'start',
  'goal',
  'wishlist',
  'posts',
  'offers',
  'shop',
  'courses',
  'events',
  'about',
  'faq',
  'recommendations',
] as const;
export type MenuTarget = (typeof MENU_TARGETS)[number];
export const MENU_MAX = 24;
export const MENU_TITLE_MAX = 40;
const menuTitle = z.string().trim().min(1).max(MENU_TITLE_MAX);
export const pageMenu = z
  .array(
    z.union([
      z.strictObject({ kind: z.enum(MENU_TARGETS), title: menuTitle.optional() }),
      z.strictObject({
        kind: z.literal('link'),
        title: menuTitle,
        url: z
          .string()
          .trim()
          .max(1600)
          .transform((input) => webAddress(input) ?? '')
          .pipe(z.string().min(1).max(1600)),
      }),
    ]),
  )
  .max(MENU_MAX)
  .refine((items) => {
    const internal = items.filter((item) => item.kind !== 'link');
    return new Set(internal.map((item) => item.kind)).size === internal.length;
  });
export type PageMenu = z.infer<typeof pageMenu>;

export const sectionContent = {
  header: z.strictObject({ menu: pageMenu.optional(), menu_hidden: z.boolean().optional() }),
  about: z.strictObject({ title, text: z.string().trim().max(ABOUT_MAX).default('') }),
  offers: z.strictObject({ title }),
  shop: z.strictObject({ title }),
  courses: z.strictObject({ title }),
  posts: z.strictObject({ title }),
  events: z.strictObject({ title, items: z.array(event).max(EVENTS_MAX).default([]) }),
  faq: z.strictObject({ title, items: z.array(question).max(FAQ_MAX).default([]) }),
} satisfies Record<SectionKind, z.ZodType>;

/** «mira.example» wird zu «https://mira.example/»; ergibt null, wenn daraus keine Adresse im Web wird. */
export function webAddress(text: string) {
  const value = text.trim();
  const full = /^[a-z][a-z\d+.-]*:/i.test(value) && !/^[^/:]+:\d/.test(value) ? value : `https://${value}`;
  if (!URL.canParse(full)) return null;
  const url = new URL(full);
  return /^https?:$/.test(url.protocol) && url.hostname.includes('.') && !url.username ? url.href : null;
}
export const SEO_TITLE_MAX = 70;
export const SEO_TEXT_MAX = 200;

/** Marken im Text eines Beitrags (V-3): dazwischen ist er gesperrt, ohne Endmarke bis zum Schluss. */
export type PaywallMark = 'paywall_start' | 'paywall_end';
export const isMark = (block: { kind: string }) =>
  block.kind === 'paywall_start' || block.kind === 'paywall_end';

/** Hält je Baustein fest, ob er gesperrt ist. Ohne Marke ist es der ganze Text. */
export function lockBlocks<T extends { kind: string }>(blocks: T[], open: boolean) {
  let locked = !blocks.some(isMark);
  return blocks.map((block) => {
    if (isMark(block)) locked = block.kind === 'paywall_start';
    return { ...block, is_locked: !open && locked && !isMark(block) };
  });
}

export const LINE_LENGTH = 64;
const LINES_MAX = 12;
/** Länge der Platzhalterzeilen hinter Milchglas. Sie stammt aus der Zahl der Zeichen, nie aus dem Text (M-2). */
export function placeholderLines(counts: number[]) {
  const lines: number[] = [];
  for (const count of counts)
    for (let rest = count; rest > 0 && lines.length < LINES_MAX; rest -= LINE_LENGTH)
      lines.push(Math.min(rest, LINE_LENGTH));
  return lines;
}
type Named = { slug: string } | null;
/** Adresse des Gekauften auf der Seite des Creators; leer bei Trinkgeld, Mitgliedschaft und Zeitpass. */
export const purchasePath = (item?: { posts?: Named; products?: Named; courses?: Named; bundles?: Named }) =>
  item?.posts
    ? `/beitrag/${item.posts.slug}`
    : item?.products
      ? `/produkt/${item.products.slug}`
      : item?.courses
        ? `/kurs/${item.courses.slug}`
        : item?.bundles
          ? `/bundle/${item.bundles.slug}`
          : '';
/** Eine Zugangsregel mit einem Datum in der Zukunft öffnet noch nichts (I-4). */
export const opensLater = (rule: { available_from?: Date | string | null }) =>
  Boolean(rule.available_from && new Date(rule.available_from) > new Date());
export const LOCK_MESSAGE_MAX = 200;

/** Teil einer Adresse aus einem Titel: «Grüsse aus Zürich» wird zu «gruesse-aus-zuerich». */
export const toSlug = (text: string) =>
  text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');

/** Länder, in denen Creator zum Start eine Auszahlung einrichten können, mit ihrer Währung. */
export const PAYOUT_COUNTRIES = { CH: 'CHF', DE: 'EUR', AT: 'EUR' } as const;
export type PayoutCountry = keyof typeof PAYOUT_COUNTRIES;

/** Adresse der Seite eines Creators: name.aera.example. Ohne Domain, also unter einer IP-Adresse, ein Pfad. */
export function creatorUrl(origin: string, handle: string) {
  const url = new URL(origin);
  if (/^[\d.]+$|:/.test(url.hostname)) return `${url.origin}/c/${handle}`;
  url.hostname = `${handle}.${url.hostname}`;
  return url.origin;
}

export function sponsoringUrl(origin: string, handle?: string) {
  const url = new URL(origin);
  if (/^[\d.]+$|:/.test(url.hostname)) {
    url.pathname = '/sponsoring';
    if (handle) url.searchParams.set('creator', handle);
  } else {
    url.hostname = 'sponsoring.' + url.hostname;
    url.pathname = handle ? '/kit/' + encodeURIComponent(handle) : '/';
  }
  return url.href;
}

const footballRoute = /^\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/;

/** Umkehrung von `creatorUrl`. Nimmt auch den blossen Namen an, so wie ihn jemand abtippt. */
export function handleOf(origin: string, address: string) {
  const text = address.trim().toLowerCase();
  const [, name] = text.match(/^@?([a-z0-9-]+)$/) ?? [];
  if (name) return name;
  const given = /^https?:\/\//.test(text) ? text : `https://${text}`;
  if (!URL.canParse(given)) return null;
  const { host, pathname } = new URL(given);
  const suffix = `.${new URL(origin).host}`;
  if (host === 'sponsoring' + suffix) return pathname.match(/^\/kit\/([a-z0-9-]+)\/?$/)?.[1] ?? null;
  if (host === 'fm' + suffix) return pathname.match(footballRoute)?.[1] ?? null;
  if (host.endsWith(suffix)) return host.slice(0, -suffix.length);
  return (host === suffix.slice(1) && pathname.match(/^\/c\/([a-z0-9-]+)/)?.[1]) || null;
}

/** Der FM-Host hat ein eigenes Verzeichnis und pro Karriere genau zwei Pfadsegmente. */
export function footballPath(pathname: string) {
  if (pathname === '/') return '/fm';
  const match = pathname.match(footballRoute);
  return match ? `/c/${match[1]}/vereinsheft/${match[2]}` : null;
}

/**
 * Weg zu einer Creator-Seite, ohne die Hauptdomain zu verlassen: «mira.aera.example/beitrag/x» wird zu
 * «/c/mira/beitrag/x». Null für alles, was keine Creator-Seite ist.
 */
export function appPath(origin: string, address: string) {
  const suffix = `.${new URL(origin).host}`;
  if (!URL.canParse(address)) return null;
  const { host, pathname, search, hash } = new URL(address);
  const handle = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
  if (!/^[a-z0-9-]+$/.test(handle)) return null;
  if (handle === 'sponsoring') return null;
  if (handle === 'fm') {
    const path = footballPath(pathname);
    return path && path + search + hash;
  }
  const own = pathname === '/' || /^\/(beitrag|produkt|bundle|kurs|links|vereinsheft)(\/|$)/.test(pathname);
  return `${own ? `/c/${handle}` : ''}${own && pathname === '/' ? '' : pathname}${search}${hash}`;
}

export const TAG_MAX = 40;
export const TAGS_MAX = 10;
export const COLLECTION_TITLE_MAX = 80;
export const COLLECTION_TEXT_MAX = 500;
export const COLLECTION_POSTS_MAX = 500;
export const TEMPLATE_NAME_MAX = 60;
export const TEMPLATES_MAX = 20;

/** Reaktionen zur Auswahl (I-7), in der Reihenfolge der Anzeige. */
export const REACTIONS = ['❤️', '👏', '🔥', '😂', '😮'] as const;
/** Auswahl bei Kommentaren. Das erste ist «Gefällt mir» und steht immer da. */
export const COMMENT_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👏', '🎉', '🙏'] as const;
/** E-Mails und Mitteilungen, die Fans je Creator einstellen (F-6, F-8). Eine Art kommt dazu, sobald sie verschickt wird. */
export const FAN_NOTIFICATIONS = [
  'new_post',
  'live',
  'message',
  'comment_reply',
  'community',
  'offer',
] as const;
/** Dazu, was nur die eigene Seite betrifft: Nachrichten von Fans (D-1) und Kommentare zu den Beiträgen (I-7). */
export const NOTIFICATIONS = [...FAN_NOTIFICATIONS, 'creator_tasks', 'post_comment'] as const;
export const COMMENT_MAX = 2000;
/** Bilder und Videos an einem Kommentar. */
export const COMMENT_MEDIA_MAX = 4;
