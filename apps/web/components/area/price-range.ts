import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';

export const inRange = (minor: number | null): minor is number =>
  minor !== null && minor >= PRICE_MIN && minor <= PRICE_MAX;
