import { mapTexts, otherLocale, type PageLocale } from '@aera/core/translation';
import type { creators, DbLike } from '@aera/db';
import { openGoal } from '@aera/db/goals';

type Texts = Record<string, string>;
export const TEXT_GROUPS = ['profile', 'home', 'offers', 'products', 'courses', 'links'] as const;
type Group = (typeof TEXT_GROUPS)[number];

/** Jeder Text, den Besucher auf den Seiten eines Creators lesen, einmal und in der Reihenfolge der Seite. */
export async function pageTexts(db: DbLike, creator: creators) {
  const creator_id = creator.id;
  const [pages, tiers, products, courses, bundles, goal] = await Promise.all([
    db.pages.findMany({
      where: { creator_id },
      include: { page_sections: { where: { is_visible: true }, orderBy: { position: 'asc' } } },
      orderBy: [{ kind: 'asc' }, { slug: 'asc' }],
    }),
    db.tiers.findMany({ where: { creator_id, status: { not: 'archived' } }, orderBy: { rank: 'asc' } }),
    db.products.findMany({
      where: { creator_id, status: 'published', deleted_at: null },
      orderBy: { id: 'desc' },
    }),
    db.courses.findMany({
      where: { creator_id, status: 'published' },
      include: {
        modules: {
          orderBy: { position: 'asc' },
          include: { lessons: { orderBy: { position: 'asc' }, select: { title: true } } },
        },
      },
      orderBy: { id: 'desc' },
    }),
    db.bundles.findMany({ where: { creator_id, status: 'published' }, orderBy: { id: 'desc' } }),
    openGoal(db, creator_id),
  ]);
  const found = new Map<string, Group>();
  const add = (group: Group, ...texts: (string | null)[]) => {
    for (const text of texts) if (text?.trim() && !found.has(text)) found.set(text, group);
  };
  add('profile', creator.bio);
  for (const page of pages) {
    const group = page.kind === 'home' ? 'home' : 'links';
    for (const { kind, content } of page.page_sections)
      // Den Ort eines Termins sehen Besucher nicht.
      mapTexts({ ...(content as object), ...(kind === 'booking' && { place: undefined }) }, (text) => {
        add(group, text);
        return text;
      });
    add(group, page.seo_title, page.seo_description);
  }
  if (goal) add('home', goal.title, goal.text);
  for (const tier of tiers) add('offers', tier.name, tier.description, tier.trial_text, ...tier.benefits);
  for (const product of [...products, ...bundles]) add('products', product.name, product.description);
  for (const course of courses) {
    add('courses', course.name, course.description);
    // Titel stehen im Aufbau auf der Seite des Kurses. Die Lektionen selbst bleiben in einer Sprache.
    for (const { title, lessons } of course.modules)
      if (lessons.length) add('courses', title, ...lessons.map((lesson) => lesson.title));
  }
  return [...found]
    .map(([source, group]) => ({ source, group }))
    .sort((a, b) => TEXT_GROUPS.indexOf(a.group) - TEXT_GROUPS.indexOf(b.group));
}

/** Schema `PageTranslation`: jeder Text der Seite mit seiner Übersetzung, falls es sie gibt. */
export async function translationView(db: DbLike, creator: creators) {
  const locale = otherLocale(creator.locale);
  const [sources, row] = await Promise.all([
    pageTexts(db, creator),
    db.page_translations.findUnique({ where: { creator_id_locale: { creator_id: creator.id, locale } } }),
  ]);
  const texts = (row?.texts ?? {}) as Texts;
  return {
    page_locale: creator.locale,
    locale,
    is_published: row?.is_published ?? false,
    texts: sources.map(({ source, group }) => ({
      source,
      group,
      text: Object.hasOwn(texts, source) ? texts[source]! : null,
    })),
  };
}

/**
 * Sprache, in der die Seite erscheint, und die Funktion, die ihre Texte übersetzt. Was nicht übersetzt ist, bleibt im
 * Original stehen. `drafts` zeigt dem Creator auch eine Fassung, die noch nicht öffentlich ist.
 */
export async function translator(
  db: DbLike,
  creator: creators,
  wanted: PageLocale | undefined,
  drafts: boolean,
) {
  const locale = otherLocale(creator.locale);
  const row = await db.page_translations.findUnique({
    where: { creator_id_locale: { creator_id: creator.id, locale } },
  });
  const other = row && (row.is_published || drafts) ? row : null;
  const texts = (other && wanted === locale ? other.texts : {}) as Texts;
  const t = <T extends string | null>(text: T) =>
    (text !== null && Object.hasOwn(texts, text) ? texts[text] : text) as T;
  return {
    locale: other && wanted === locale ? locale : creator.locale,
    locales: other ? [creator.locale, locale] : [creator.locale],
    t,
    sections: <S extends { content: unknown }>(sections: S[]) =>
      sections.map((section) => ({ ...section, content: mapTexts(section.content as object, t) })),
  };
}
