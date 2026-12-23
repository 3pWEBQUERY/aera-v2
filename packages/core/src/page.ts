import { z } from 'zod';

/** Regeln für «Mein Bereich», die API und Web gemeinsam nutzen. */

/** Abschnitte der Startseite. Kurse folgen in Stufe 3, die Link-Seite (S-5) hat eigene: `LINK_SECTIONS`. */
export const HOME_SECTIONS = ['header', 'about', 'offers', 'posts', 'events', 'faq'] as const;
export type SectionKind = (typeof HOME_SECTIONS)[number];

/** Ansichten der Creator-Seite: Bild neben dem Inhalt, oder breites Titelbild mit Reitern darunter. */
export const PAGE_LAYOUTS = ['split', 'banner'] as const;
export type PageLayout = (typeof PAGE_LAYOUTS)[number];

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

export const sectionContent = {
  header: z.strictObject({}),
  about: z.strictObject({ title, text: z.string().trim().max(ABOUT_MAX).default('') }),
  offers: z.strictObject({ title }),
  posts: z.strictObject({ title }),
  events: z.strictObject({ title, items: z.array(event).max(EVENTS_MAX).default([]) }),
  faq: z.strictObject({ title, items: z.array(question).max(FAQ_MAX).default([]) }),
} satisfies Record<SectionKind, z.ZodType>;

/** Abschnitte der Link-Seite, von der API in dieser Reihenfolge angelegt. */
export const LINK_SECTIONS = ['header', 'links', 'offers', 'posts'] as const;
export type LinkSectionKind = (typeof LINK_SECTIONS)[number];
export const LINKS_MAX = 50;
export const LINK_TITLE_MAX = 80;
/** «mira.example» wird zu «https://mira.example/»; ergibt null, wenn daraus keine Adresse im Web wird. */
export function webAddress(text: string) {
  const value = text.trim();
  const full = /^[a-z][a-z\d+.-]*:/i.test(value) && !/^[^/:]+:\d/.test(value) ? value : `https://${value}`;
  if (!URL.canParse(full)) return null;
  const url = new URL(full);
  return /^https?:$/.test(url.protocol) && url.hostname.includes('.') && !url.username ? url.href : null;
}
const link = z.strictObject({
  title: z.string().trim().min(1).max(LINK_TITLE_MAX),
  url: z
    .string()
    .max(2000)
    .refine((v) => webAddress(v) === v, 'muss eine Adresse im Web sein'),
});
export type PageLink = z.infer<typeof link>;
export const linkSectionContent = {
  header: z.strictObject({}),
  links: z.strictObject({ items: z.array(link).max(LINKS_MAX).default([]) }),
  offers: z.strictObject({}),
  posts: z.strictObject({}),
} satisfies Record<LinkSectionKind, z.ZodType>;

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
/** Adresse des Gekauften auf der Seite des Creators; leer bei Trinkgeld und Mitgliedschaft. */
export const purchasePath = (item?: { posts: { slug: string } | null; products: { slug: string } | null }) =>
  item?.posts ? `/beitrag/${item.posts.slug}` : item?.products ? `/produkt/${item.products.slug}` : '';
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

/** Umkehrung von `creatorUrl`. Nimmt auch den blossen Namen an, so wie ihn jemand abtippt. */
export function handleOf(origin: string, address: string) {
  const text = address.trim().toLowerCase();
  const [, name] = text.match(/^@?([a-z0-9-]+)$/) ?? [];
  if (name) return name;
  const given = /^https?:\/\//.test(text) ? text : `https://${text}`;
  if (!URL.canParse(given)) return null;
  const { host, pathname } = new URL(given);
  const suffix = `.${new URL(origin).host}`;
  if (host.endsWith(suffix)) return host.slice(0, -suffix.length);
  return (host === suffix.slice(1) && pathname.match(/^\/c\/([a-z0-9-]+)/)?.[1]) || null;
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
/** E-Mails, die Fans je Creator einstellen (F-6). Eine Art kommt dazu, sobald sie verschickt wird. */
export const FAN_NOTIFICATIONS = ['new_post', 'message', 'comment_reply'] as const;
export const COMMENT_MAX = 2000;
