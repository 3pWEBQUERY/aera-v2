import { PRICE_MIN } from './onboarding';

/** Regeln für Empfehlungen und Aktionsseiten, die API, Worker und Web gemeinsam nutzen (W-4 bis W-6). */

/** Im Browser trägt die Adresse den Link eines Fans als «?von=abc» weiter. Gespeichert wird auf dem Gerät nichts. */
export const FAN_PARAM = 'von';
export type RewardKind = 'free_month' | 'credit';
/** So lange muss die Zahlung der geworbenen Person stehen, bis die Belohnung frei wird. */
export const REWARD_WAIT_DAYS = 14;
/** So viele Belohnungen gibt es je Fan und Creator in zwölf Monaten. */
export const REWARDS_PER_YEAR = 12;
export const CREDIT_MIN = 100;
export const CREDIT_MAX = 5000;
/**
 * Wie viel Guthaben ein Kauf verbraucht. Der Rest ist entweder null oder mindestens der kleinste Betrag, den Stripe
 * noch belastet.
 */
export function usableCredit(amount: number, balance: number) {
  const credit = Math.min(amount, balance);
  return credit === amount ? credit : Math.max(0, Math.min(credit, amount - PRICE_MIN));
}

export const RECOMMENDATION_NOTE_MAX = 160;
/** So viele Seiten empfiehlt ein Creator höchstens auf einmal. */
export const RECOMMENDATIONS_MAX = 12;
/** So viele Anfragen dürfen gleichzeitig auf eine Antwort warten. */
export const RECOMMENDATION_REQUESTS_MAX = 10;

export const CAMPAIGN_TITLE_MAX = 80;
export const CAMPAIGN_TEXT_MAX = 2000;
export const CAMPAIGNS_MAX = 20;
export type CampaignState = 'upcoming' | 'live' | 'ended';

export function campaignState(
  { starts_at, ends_at }: { starts_at: Date | string; ends_at: Date | string | null },
  now = Date.now(),
): CampaignState {
  if (new Date(starts_at).getTime() > now) return 'upcoming';
  return ends_at && new Date(ends_at).getTime() <= now ? 'ended' : 'live';
}
