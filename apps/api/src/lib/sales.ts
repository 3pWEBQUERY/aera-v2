import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { postPrices } from './prices';
import { invalidField } from './problem';

export const access = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal(['public', 'follower', 'purchase']), tier_id: z.null().optional() }),
      z.strictObject({ kind: z.literal('tier'), tier_id: z.uuid() }),
    ]),
  )
  .min(1)
  .max(50);
export type Access = z.infer<typeof access>;
export const lockedVisibility = z.enum(['blurred', 'title_only', 'hidden']);

/** Zugang und Preis als Startwert für neue Beiträge oder als Vorlage (V-6). */
export const salesSettings = {
  access,
  prices: postPrices,
  locked_visibility: lockedVisibility,
};

export const templateSettings = z.strictObject({
  ...salesSettings,
  locked_visibility: lockedVisibility.nullable().default(null),
});
export async function findTemplate(db: DbLike, creator_id: string, id: string) {
  const row = await db.pricing_templates.findFirst({ where: { id, creator_id } });
  if (!row) throw invalidField('pricing_template_id', 'not_found', 'Diese Vorlage gibt es nicht');
  return { ...row, settings: templateSettings.parse(row.settings) };
}

/** Stärke des Milchglases und sichtbare Angaben (M-7). Die Länge des Anrisses wirkt noch nicht. */
export const previewSettings = z.strictObject({
  blur: z.enum(['light', 'medium', 'strong']),
  teaser_length: z.number().int().min(0).max(2000),
  show: z.array(z.enum(['title', 'date', 'media_count', 'duration', 'comment_count'])).max(5),
});
export type PreviewSettings = z.infer<typeof previewSettings>;

export async function requireTiers(db: DbLike, creator: Pick<creators, 'id'>, ids: string[]) {
  const usable = await db.tiers.count({
    where: { id: { in: ids }, creator_id: creator.id, status: { not: 'archived' } },
  });
  if (usable !== new Set(ids).size) throw invalidField('access', 'not_found', 'Diese Stufe gibt es nicht');
}
export const tierIds = (rules: Access) =>
  rules.flatMap((rule) => (rule.kind === 'tier' ? [rule.tier_id] : []));
