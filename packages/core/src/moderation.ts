/** Meldungen und Massnahmen (A-3 bis A-5). */
export const REPORT_CATEGORIES = [
  'minor_safety',
  'illegal',
  'copyright',
  'harassment',
  'fraud',
  'adult',
  'spam',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/** Stunden bis zum Entscheid. Je grösser der mögliche Schaden, desto kürzer. */
const DUE_HOURS: Record<ReportCategory, number> = {
  minor_safety: 24,
  illegal: 24,
  copyright: 72,
  harassment: 72,
  fraud: 72,
  adult: 72,
  spam: 168,
  other: 168,
};
export const reportDueAt = (category: ReportCategory, from = new Date()) =>
  new Date(from.getTime() + DUE_HOURS[category] * 3600 * 1000);

/** Was sich melden lässt. Bilder meldet man mit der Seite, dem Beitrag oder der Nachricht. */
export const REPORT_TARGETS = [
  'creator',
  'post',
  'comment',
  'product',
  'message',
  'forum_thread',
  'forum_comment',
] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const ACTIONS = ['block_content', 'suspend_account', 'hold_payouts'] as const;
export type ModerationKind = (typeof ACTIONS)[number];
/** Welche Massnahme wozu passt. */
export const ACTION_TARGETS = {
  block_content: ['post', 'comment', 'product', 'message', 'media', 'forum_thread', 'forum_comment'],
  suspend_account: ['creator', 'user'],
  hold_payouts: ['creator'],
} as const satisfies Record<ModerationKind, readonly string[]>;
export type ActionTarget = (typeof ACTION_TARGETS)[ModerationKind][number];

export const REPORT_TEXT_MAX = 3000;
export const REASON_MAX = 2000;
