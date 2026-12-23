import { addDays, addMonths } from '@aera/core/time';

export const PAYMENT_KINDS = [
  'subscription',
  'post',
  'product',
  'tip',
  'paid_message',
  'message_unlock',
] as const;
export const PERIODS = ['all', 'month', 'last', 'year'] as const;
export interface IncomeFilter {
  kind?: (typeof PAYMENT_KINDS)[number];
  period: (typeof PERIODS)[number];
}

export function incomePath({ kind, period }: IncomeFilter, cursor?: string) {
  const given = Object.entries({ art: kind, zeit: period === 'all' ? undefined : period, cursor });
  const params = new URLSearchParams(given.flatMap(([key, value]) => (value ? [[key, value]] : [])));
  return `/studio/einnahmen${params.size ? `?${params}` : ''}`;
}

/** Erster und letzter Tag eines Zeitraums; `today` ist der Tag in der Zeitzone des Kontos. */
export function periodDays(period: IncomeFilter['period'], today: string): { from?: string; to?: string } {
  const month = today.slice(0, 7);
  if (period === 'month') return { from: `${month}-01` };
  if (period === 'last') return { from: `${addMonths(month, -1)}-01`, to: addDays(`${month}-01`, -1) };
  if (period === 'year') return { from: `${today.slice(0, 4)}-01-01` };
  return {};
}
