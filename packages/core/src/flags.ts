/** Schalter im Admin-Bereich (A-9). Jeder stoppt nur Neues; was schon da ist, bleibt erreichbar. */
export const FLAGS = ['creator_sign_up', 'checkout', 'uploads', 'comments'] as const;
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
] as const;
export const PLANS = ['standard', 'pro'] as const;
