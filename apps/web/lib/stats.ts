import { addDays } from '@aera/core/time';
import type { AnalyticsSummary } from './types';

export const PERIOD_DAYS = [7, 30, 90, 365] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];
export const METRICS = [
  'revenue',
  'visits',
  'new_members',
  'mrr',
  'active_members',
  'post_views',
  'churn_bps',
  'recovered_payments',
] as const;
export type Metric = (typeof METRICS)[number];

export interface StatsView {
  visible: Metric[];
  active?: Metric;
  compare: boolean;
  style: 'line' | 'bars';
}

export const defaultView: StatsView = {
  visible: ['revenue', 'visits', 'new_members', 'mrr'],
  compare: true,
  style: 'line',
};

/** Unbekannte oder doppelte Karten aus älteren Ansichten überspringen. */
export function readView(saved: string | null): StatsView {
  if (!saved) return defaultView;
  try {
    const view = JSON.parse(saved);
    if (!Array.isArray(view?.visible)) return defaultView;
    const visible = [...new Set(view.visible.filter((key: Metric) => METRICS.includes(key)) as Metric[])];
    if (!visible.length) return defaultView;
    return {
      visible,
      active: visible.includes(view.active) ? view.active : undefined,
      compare: view.compare !== false,
      style: view.style === 'bars' ? 'bars' : 'line',
    };
  } catch {
    return defaultView;
  }
}

export interface Bar {
  /** Erster Tag des Balkens. */
  day: string;
  value: number;
}
/** Ab so vielen Tagen steht ein Balken für eine Woche; schmaler wären sie auf dem Handy nicht zu treffen. */
const WEEKLY_FROM = 91;
export const isWeekly = (days: number) => days >= WEEKLY_FROM;

/** Ein Balken je Tag oder Woche, auch wo nichts war. Die letzte Woche endet mit dem Zeitraum. */
export function bars(
  {
    from,
    to,
    series,
  }: Pick<AnalyticsSummary, 'from' | 'to'> & {
    series: { day: string; metric: string; value: number; currency?: string | null }[];
  },
  metric: string,
  currency?: string,
  aggregate: 'sum' | 'last' = 'sum',
): Bar[] {
  const values = new Map<string, number>();
  for (const point of series)
    if (point.metric === metric && (!point.currency || point.currency === currency))
      values.set(point.day, (values.get(point.day) ?? 0) + point.value);
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  // Bestände und die Kündigungsrate laufen bis zur nächsten Änderung weiter.
  // Bei Wochen zählt nur der Stand am letzten Tag.
  if (aggregate === 'last') {
    let value = 0;
    for (const day of days) {
      value = values.get(day) ?? value;
      values.set(day, value);
    }
  }
  const size = isWeekly(days.length) ? 7 : 1;
  const list: Bar[] = [];
  for (let end = days.length; end > 0; end -= size) {
    const slot = days.slice(Math.max(0, end - size), end);
    list.unshift({
      day: slot[0]!,
      value:
        aggregate === 'last'
          ? values.get(slot.at(-1)!)!
          : slot.reduce((sum, day) => sum + (values.get(day) ?? 0), 0),
    });
  }
  return list;
}

/** «active_members» ist hier ein Bestand. Im Forum zählt derselbe Schlüssel Tagesaktivität. */
export function analyticsBars(period: Parameters<typeof bars>[0], metric: Metric, currency?: string) {
  const level = metric === 'mrr' || metric === 'active_members' || metric === 'churn_bps';
  return bars(period, metric, currency, level ? 'last' : 'sum');
}

/** Runde Werte für die Achse, von null bis über das Maximum, mit höchstens so vielen Schritten. */
export function ticks(max: number, unit = 1, steps = 3): number[] {
  const raw = Math.max(max / unit, 1) / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((n) => n * power).find((n) => n >= raw)!,
  );
  const count = Math.ceil(Math.max(max / unit, 1) / step);
  return Array.from({ length: count + 1 }, (_, i) => i * step * unit);
}

/** Zeiträume der Übersicht im Studio. */
export const OVERVIEW_DAYS = [7, 30, 90] as const;

/** Achse für einen Bestand wie die Mitglieder: beginnt knapp unter dem kleinsten Wert statt bei null. */
export function levelTicks(values: number[]): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const step = ticks(high - low)[1]!;
  let floor = Math.floor(low / step) * step;
  // Sonst läge die Linie auf dem Rand, bei gleichbleibendem Wert auch oben.
  if (floor === low && floor > 0) floor -= step;
  const count = Math.max(1, Math.ceil((high - floor) / step) + (high === low && high > 0 ? 1 : 0));
  return Array.from({ length: count + 1 }, (_, i) => floor + i * step);
}

/** Veränderung in Basispunkten; ohne Wert davor gibt es keine. */
export const change = (now: number, before: number) =>
  before > 0 ? Math.round(((now - before) / before) * 10_000) : null;
