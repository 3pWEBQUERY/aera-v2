import { z } from 'zod';

/** Regeln für «Mein Bereich», die API und Web gemeinsam nutzen. */

/** Abschnitte der Startseite. Kurse folgen in Stufe 3, die Link-Seite (S-5) hat eigene. */
export const HOME_SECTIONS = ['header', 'about', 'offers', 'posts', 'events', 'faq'] as const;
export type SectionKind = (typeof HOME_SECTIONS)[number];

export const BIO_MAX = 160;
export const SECTION_TITLE_MAX = 60;
export const ABOUT_MAX = 4000;
export const FAQ_MAX = 30;
export const EVENTS_MAX = 50;
export const BENEFITS_MAX = 12;
export const BENEFIT_MAX = 80;
export const POST_TITLE_MAX = 120;
export const POST_TEXT_MAX = 50_000;
export const PRODUCT_TEXT_MAX = 300;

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

/** Text eines Beitrags in Absätze teilen und wieder zusammensetzen. */
export const toParagraphs = (text: string) =>
  text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
export const fromParagraphs = (paragraphs: string[]) => paragraphs.join('\n\n');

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
