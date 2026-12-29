import { website } from '@aera/core/website';
import { mapTexts, otherLocale, PAGE_LOCALES, type PageLocale } from '@aera/core/translation';
import type { creators, DbLike } from '@aera/db';
import { openGoal } from '@aera/db/goals';

type Texts = Record<string, string>;
export const TEXT_GROUPS = ['profile', 'home', 'offers', 'products', 'courses', 'links'] as const;
type Group = (typeof TEXT_GROUPS)[number];

/** Jeder Text, den Besucher auf den Seiten eines Creators lesen, einmal und in der Reihenfolge der Seite. */
export async function pageTexts(db: DbLike, creator: creators) {
  const creator_id = creator.id;
  const [pages, tiers, products, courses, bundles, goal, design] = await Promise.all([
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
    db.creator_websites.findUnique({ where: { creator_id }, select: { live: true } }),
  ]);
  const found = new Map<string, Group>();
  const add = (group: Group, ...texts: (string | null)[]) => {
    for (const text of texts) if (text?.trim() && !found.has(text)) found.set(text, group);
  };
  add('profile', creator.bio);
  for (const page of pages) {
    const group = page.kind === 'home' ? 'home' : 'links';
    if (group === 'links') {
      const { intro } = page.settings as { intro?: unknown };
      if (typeof intro === 'string') add(group, intro);
    }
    for (const { kind, content } of page.page_sections)
      // Den Ort eines Termins sehen Besucher nicht.
      mapTexts({ ...(content as object), ...(kind === 'booking' && { place: undefined }) }, (text) => {
        add(group, text);
        return text;
      });
    add(group, page.seo_title, page.seo_description);
  }
  const live = website.safeParse(design?.live);
  if (live.success) {
    const site = live.data;
    add(
      'home',
      site.footerTitle ?? null,
      site.footerText ?? null,
      ...[...site.nav, ...site.foot].filter((l) => !l.hidden).map((l) => l.label),
    );
    for (const p of site.pages) {
      add('home', p.name);
      for (const b of p.blocks.filter((b) => b.visible)) {
        add(
          'home',
          b.title,
          b.text ?? null,
          b.alt ?? null,
          b.kicker ?? null,
          b.bookButton ?? null,
          b.button ?? null,
          b.second ?? null,
        );
        for (const item of b.items ?? []) if (!item.hidden) add('home', item.label);
        for (const entry of b.entries ?? []) add('home', entry.heading, b.kind === 'faq' ? entry.body : null);
      }
    }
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
export async function translationView(db: DbLike, creator: creators, target?: PageLocale) {
  const locale = target && target !== creator.locale ? target : otherLocale(creator.locale);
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
  const published = await db.page_translations.findMany({
    where: { creator_id: creator.id, is_published: true },
    select: { locale: true },
  });
  const locales = [
    creator.locale,
    ...PAGE_LOCALES.filter((key) => key !== creator.locale && published.some((row) => row.locale === key)),
  ];
  // Nur die gewünschte Übersetzung laden. Auch bei gleichzeitiger Rücknahme nie einen Entwurf ausgeben.
  const row =
    wanted && wanted !== creator.locale && (drafts || locales.includes(wanted))
      ? await db.page_translations.findUnique({
          where: {
            creator_id_locale: { creator_id: creator.id, locale: wanted },
            ...(!drafts && { is_published: true }),
          },
          select: { texts: true, locale: true },
        })
      : null;
  const texts = (row?.texts ?? {}) as Texts;
  const t = <T extends string | null>(text: T) =>
    (text !== null && Object.hasOwn(texts, text) ? texts[text] : text) as T;
  return {
    locale: row?.locale ?? creator.locale,
    locales,
    t,
    sections: <S extends { content: unknown }>(sections: S[]) =>
      sections.map((section) => ({ ...section, content: mapTexts(section.content as object, t) })),
  };
}
