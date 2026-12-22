import type { Tier } from '@/lib/types';

export const monthlyPrice = (tier: Tier, currency: string) =>
  tier.prices.find((p) => p.billing_interval === 'month' && p.currency === currency);

/** Von günstig nach teuer, so wie Fans sie sehen. */
export const byPrice = (currency: string) => (a: Tier, b: Tier) =>
  (monthlyPrice(a, currency)?.amount_minor ?? 0) - (monthlyPrice(b, currency)?.amount_minor ?? 0);
