/** Treue-Belohnungen (B-5). */
export const LOYALTY_MONTHS_MAX = 120;
export const LOYALTY_RULES_MAX = 20;
export const BADGE_MAX = 40;
export const LOYALTY_REWARDS = ['badge', 'post', 'product', 'discount'] as const;
export type LoyaltyReward = (typeof LOYALTY_REWARDS)[number];
