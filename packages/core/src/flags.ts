/** Schalter im Admin-Bereich (A-9). Football sperrt auch Lesezugriffe, die übrigen stoppen nur neue Vorgänge. */
export const FLAGS = ['creator_sign_up', 'checkout', 'uploads', 'comments', 'football'] as const;
export type Flag = (typeof FLAGS)[number];

export const MESSAGE_AUDIENCES = ['all', 'creators', 'fans'] as const;
export const MESSAGE_SEVERITIES = ['info', 'warning', 'critical'] as const;
export const SYSTEM_MESSAGE_MAX = 500;

/** Was eine Plattformgebühr haben kann; die Reihenfolge gilt auch in der Oberfläche. */
export const FEE_KINDS = [
  'subscription',
  'post',
  'product',
  'tip',
  'paid_message',
  'message_unlock',
  'request',
  'booking',
  'group_session',
  'question',
  'gift',
  'course',
  'bundle',
  'pass',
] as const;
/** Tarife der Creator, der kleinste zuerst (S-7). */
export const PLANS = ['standard', 'pro', 'premium', 'business'] as const;
export type PlanCode = (typeof PLANS)[number];
export const PLAN_NAMES: Record<PlanCode, string> = {
  standard: 'Standard',
  pro: 'Pro',
  premium: 'Premium',
  business: 'Business',
};
/** Link-Seiten neben der ersten. Nach einem Wechsel nach unten bleiben alle, nur neue gehen nicht mehr. */
export const PLAN_LINK_PAGES: Record<PlanCode, number> = {
  standard: 10,
  pro: 10,
  premium: 50,
  business: 100,
};
export const toPlan = (code: string | null | undefined): PlanCode =>
  PLANS.find((plan) => plan === code) ?? 'standard';
