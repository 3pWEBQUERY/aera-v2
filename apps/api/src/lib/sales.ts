import { opensLater } from '@aera/core/page';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import {
  MEMBER_PERCENT,
  NO_RULES,
  RENTAL_HOURS,
  RULE_COUNT_MAX,
  RULE_DAYS_MAX,
} from '@aera/core/sales-rules';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { oncePrices } from './prices';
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

/** Ein Beitrag kann sich später für weitere öffnen (I-4). Ein Weg gilt sofort, sonst käme anfangs niemand hinein. */
const available_from = z.iso.datetime({ offset: true }).nullable().optional();
export const postAccess = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal(['public', 'follower']),
        tier_id: z.null().optional(),
        available_from,
      }),
      z.strictObject({
        kind: z.literal('purchase'),
        tier_id: z.null().optional(),
        available_from: z.null().optional(),
      }),
      z.strictObject({ kind: z.literal('tier'), tier_id: z.uuid(), available_from }),
    ]),
  )
  .min(1)
  .max(50)
  .refine((rules) => rules.some((rule) => !opensLater(rule)), {
    message: 'Mindestens ein Weg zum Beitrag gilt sofort',
  });
export type PostAccess = z.infer<typeof postAccess>;

const ruleAmount = z.number().int().min(PRICE_MIN).max(PRICE_MAX);
const days = z.number().int().min(1).max(RULE_DAYS_MAX);
const count = z.number().int().min(1).max(RULE_COUNT_MAX);
const moment = z.iso.datetime({ offset: true });
/** Verkaufsregeln je Beitrag (V-9 bis V-14), Schema `SalesRules`. Was fehlt, ist nicht eingeschaltet. */
export const salesRules = z.strictObject({
  member_prices: z
    .array(
      z.strictObject({
        tier_id: z.uuid(),
        percent_off: z.number().int().min(MEMBER_PERCENT.min).max(MEMBER_PERCENT.max),
      }),
    )
    .max(50)
    .refine((list) => new Set(list.map((m) => m.tier_id)).size === list.length, {
      message: 'Jede Stufe hat höchstens einen Mitgliederpreis',
    })
    .default(NO_RULES.member_prices),
  free_after_days: days.nullable().default(null),
  intro_price: z.strictObject({ amount_minor: ruleAmount, ends_at: moment }).nullable().default(null),
  offer_ends_at: moment.nullable().default(null),
  quantity: count.nullable().default(null),
  first_buyers: z.strictObject({ count, amount_minor: ruleAmount }).nullable().default(null),
  access_hours: z.literal(RENTAL_HOURS).nullable().default(null),
  later_price: z.strictObject({ after_days: days, amount_minor: ruleAmount }).nullable().default(null),
  giftable: z.boolean().default(true),
  discounts_allowed: z.boolean().default(true),
  comments_buyers_only: z.boolean().default(false),
  in_pass: z.boolean().default(true),
});
/** Eine Vorlage gilt immer wieder, ein festes Datum darin wäre bald vorbei. */
export const templateRules = salesRules.refine((rules) => !rules.intro_price && !rules.offer_ends_at, {
  message: 'Vorlagen haben kein festes Datum',
});

/** Zugang und Preis als Startwert für neue Beiträge oder als Vorlage (V-6). */
export const salesSettings = {
  access,
  prices: oncePrices,
  locked_visibility: lockedVisibility,
};

export const templateSettings = z.strictObject({
  ...salesSettings,
  locked_visibility: lockedVisibility.nullable().default(null),
  sales_rules: templateRules.default(NO_RULES),
});
export async function findTemplate(db: DbLike, creator_id: string, id: string) {
  const row = await db.pricing_templates.findFirst({ where: { id, creator_id } });
  if (!row) throw invalidField('pricing_template_id', 'not_found', 'Diese Vorlage gibt es nicht');
  return { ...row, settings: templateSettings.parse(row.settings) };
}

/** Stärke des Milchglases und sichtbare Angaben (M-7). Der Anriss gilt für Texte ohne Paywall-Marke. */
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
