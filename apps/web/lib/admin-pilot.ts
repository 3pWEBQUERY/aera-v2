import { toLocal } from '@aera/core/time';
import { formatLocale } from '@aera/core/translation';

export interface Pilot {
  id: string;
  revision: number;
  creator_id: string;
  name: string;
  handle: string;
  registered_at: string;
  created_at: string;
  enrolled_at: string;
  published_at: string | null;
  first_visit_on: string | null;
  first_sale_at: string | null;
  access_ms: number | null;
  payout_expected_on: string | null;
  payout_received_on: string | null;
  next_contact_on: string | null;
  blocker: string | null;
  stopped_at: string | null;
  checkins: { created_at: string; note: string }[];
}

type Ratio = { count: number; total: number };
export interface PilotGroup {
  live: boolean;
  payments_live: boolean;
  now: string;
  items: Pilot[];
  applications: {
    id: string;
    creator_id: string;
    name: string;
    handle: string;
    applied_at: string;
    email: string;
  }[];
  summary: {
    published_under_15m: number;
    sold_7d: Ratio;
    sold_30d: Ratio;
    access_under_5s: Ratio;
  };
}

export const pilotDay = (instant: string) => toLocal(instant, 'Europe/Zurich').day;
export const stages = ['published_at', 'first_sale_at', 'payout_received_on'] as const;
type Stage = (typeof stages)[number];

/** Die Bankgutschrift hat nur ein Datum. Hier zählen Kalendertage, auch bei Zeitumstellungen. */
export function elapsed(item: Pick<Pilot, 'registered_at' | Stage>, stage: Stage) {
  const value = item[stage];
  if (!value) return null;
  const start = stage === 'payout_received_on' ? pilotDay(item.registered_at) : item.registered_at;
  const ms = Date.parse(value) - Date.parse(start);
  return ms >= 0 ? ms : null;
}

export function median(times: (number | null)[]) {
  const values = times.filter((n) => n !== null).sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
}

export function duration(ms: number, locale: string, days = false) {
  const [unit, divisor] =
    days || ms >= 86_400_000
      ? (['day', 86_400_000] as const)
      : ms >= 3_600_000
        ? (['hour', 3_600_000] as const)
        : ms >= 60_000
          ? (['minute', 60_000] as const)
          : (['second', 1000] as const);
  return new Intl.NumberFormat(formatLocale(locale), {
    style: 'unit',
    unit,
    maximumFractionDigits: unit === 'second' ? 3 : 1,
  }).format(ms / divisor);
}
