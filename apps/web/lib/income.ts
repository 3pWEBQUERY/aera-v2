import { addDays, addMonths } from '@aera/core/time';

export const PAYMENT_KINDS = [
  'subscription',
  'post',
  'product',
  'tip',
  'paid_message',
  'message_unlock',
  'request',
  'booking',
  'group_session',
  'gift',
  'bundle',
  'pass',
  'question',
  'course',
] as const;
export const PERIODS = ['all', 'month', 'last', 'year'] as const;
/** Für die Buchhaltung zählt vor allem das abgeschlossene Jahr. */
export const EXPORT_PERIODS = [...PERIODS, 'last_year'] as const;
export type ExportPeriod = (typeof EXPORT_PERIODS)[number];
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
export function periodDays(period: ExportPeriod, today: string): { from?: string; to?: string } {
  const month = today.slice(0, 7);
  if (period === 'month') return { from: `${month}-01` };
  if (period === 'last') return { from: `${addMonths(month, -1)}-01`, to: addDays(`${month}-01`, -1) };
  if (period === 'year') return { from: `${today.slice(0, 4)}-01-01` };
  if (period === 'last_year') {
    const year = Number(today.slice(0, 4)) - 1;
    return { from: `${year}-01-01`, to: `${year}-12-31` };
  }
  return {};
}
