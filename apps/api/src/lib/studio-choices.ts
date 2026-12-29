import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { containsText, page, pageArgs, searchPageQuery } from './pagination';
import { currentPrices, priceView } from './prices';

export const choiceQuery = searchPageQuery.extend({
  scope: z.enum(['post', 'access', 'purchase', 'bundle']),
});

const identity = { id: true, name: true } as const;
const named = ({ id, name }: { id: string; name: string }) => ({ id, title: name });

/** Nur die angezeigten Felder laden. Das Filtern geschieht vor der Seitengrenze. */
export async function studioChoices(db: DbLike, creator_id: string, params: z.infer<typeof choiceQuery>) {
  const { query, scope, limit } = params;
  const { where, ...args } = pageArgs(params);
  const published = { ...where, creator_id, status: 'published' };
  const byName = { ...published, ...(query && { name: containsText(query) }) };
  const bundle = scope === 'bundle';
  const [tiers, products, posts, courses] = await Promise.all([
    scope === 'access' ? db.tiers.findMany({ ...args, where: byName, select: identity }) : [],
    scope !== 'post'
      ? db.products.findMany({
          ...args,
          where: { ...byName, deleted_at: null, ...(bundle && { kind: { notIn: ['physical', 'custom'] } }) },
          select: { ...identity, prices: bundle ? currentPrices : false },
        })
      : [],
    !bundle
      ? db.posts.findMany({
          ...args,
          where: {
            ...published,
            deleted_at: null,
            ...(scope === 'purchase' && { post_access_rules: { some: { kind: 'purchase' } } }),
            ...(query && {
              OR: [
                { title: containsText(query) },
                { post_tags: { some: { tags: { name: containsText(query) } } } },
              ],
            }),
          },
          select: { id: true, title: true, slug: true },
        })
      : [],
    bundle
      ? db.courses.findMany({ ...args, where: byName, select: { ...identity, prices: currentPrices } })
      : [],
  ]);
  // UUID v7 ist für alle vier Arten derselbe Sortierschlüssel. Je Art genügt eine Seite.
  const choices = [
    ...tiers.map((row) => ({ kind: 'tier', ...named(row) })),
    ...products.map((row) => ({
      kind: 'product',
      ...named(row),
      ...(bundle && { prices: row.prices.map((p) => priceView(p)) }),
    })),
    ...posts.map((row) => ({ kind: 'post', ...row })),
    ...courses.map((row) => ({ kind: 'course', ...named(row), prices: row.prices.map((p) => priceView(p)) })),
  ];
  return page(
    choices.sort((a, b) => b.id.localeCompare(a.id)),
    limit,
    (choice) => choice,
  );
}

/** Bereits gespeicherte Ziele unabhängig von Suchbegriff und erster Seite auflösen. */
export async function automationTargets(db: DbLike, creator_id: string, ids: string[]) {
  const where = { creator_id, id: { in: ids }, status: 'published' };
  const [tiers, products, posts] = await Promise.all([
    db.tiers.findMany({ where: { ...where, status: { not: 'archived' } }, select: identity }),
    db.products.findMany({ where: { ...where, deleted_at: null }, select: identity }),
    db.posts.findMany({ where: { ...where, deleted_at: null }, select: { id: true, title: true } }),
  ]);
  return [
    ...tiers.map((row) => ({ kind: 'tier', ...named(row) })),
    ...products.map((row) => ({ kind: 'product', ...named(row) })),
    ...posts.map((row) => ({ kind: 'post', ...row })),
  ];
}
