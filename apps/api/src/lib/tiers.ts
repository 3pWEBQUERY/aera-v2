import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { imageView } from './images';
import { salePrice } from './discount';
import { currentPrices, priceView } from './prices';

export const tierInclude = { prices: currentPrices, media_assets: true } satisfies Prisma.tiersInclude;
export type TierRow = Prisma.tiersGetPayload<{ include: typeof tierInclude }>;

/** Belegte Plätze je Stufe. */
async function seatsTaken(db: DbLike, tiers: TierRow[]) {
  const limited = tiers.filter((t) => t.member_limit !== null).map((t) => t.id);
  if (!limited.length) return new Map<string, number>();
  const rows = await db.subscriptions.groupBy({
    by: ['tier_id'],
    where: { tier_id: { in: limited }, ended_at: null, status: { not: 'incomplete' } },
    _count: true,
  });
  return new Map(rows.map((r) => [r.tier_id, r._count]));
}

/** Schema `Tier` aus openapi.yaml. Die laufenden Aktionen braucht nur die Seite. */
export async function tierViews(db: DbLike, env: Env, tiers: TierRow[], sales: promo_codes[] = []) {
  const taken = await seatsTaken(db, tiers);
  return tiers.map((tier) => {
    const image = imageView(env, tier.media_assets);
    return {
      image: image && { ...image, crop: { x: tier.image_x, y: tier.image_y, zoom: tier.image_zoom } },
      image_placement: tier.image_placement,
      trial_text: tier.trial_text,
      id: tier.id,
      name: tier.name,
      description: tier.description,
      benefits: tier.benefits,
      rank: tier.rank,
      member_limit: tier.member_limit,
      trial_days: tier.trial_days,
      giftable: tier.giftable,
      seats_left:
        tier.member_limit === null ? null : Math.max(0, tier.member_limit - (taken.get(tier.id) ?? 0)),
      status: tier.status,
      prices: tier.prices.map((price) =>
        priceView(price, salePrice(sales, { kind: 'tier', id: tier.id }, price)),
      ),
    };
  });
}

export const monthlyPrice = (tier: TierRow, currency: string) =>
  tier.prices.find((p) => p.billing_interval === 'month' && p.currency === currency);

/** Eine Stufe ist fertig, wenn Name, Monatspreis und mindestens ein Vorteil da sind. */
export const missingInTier = (tier: TierRow, currency: string) =>
  !tier.name ? 'name' : !monthlyPrice(tier, currency) ? 'prices' : !tier.benefits.length ? 'benefits' : null;

/** Von günstig nach teuer, so wie Fans sie sehen. */
export const byPrice = (currency: string) => (a: TierRow, b: TierRow) =>
  Number(monthlyPrice(a, currency)?.amount_minor ?? 0) -
    Number(monthlyPrice(b, currency)?.amount_minor ?? 0) || a.rank - b.rank;
