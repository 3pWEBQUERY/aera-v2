import type { AiReport, AiUsage } from '@aera/core/ai';
import { addDays } from '@aera/core/time';
import { formatLocale } from '@aera/core/translation';

export const AI_PERIODS = [1, 7, 30, 90] as const;

const counters = [
  'requests',
  'succeeded',
  'failed',
  'measured',
  'input',
  'cached',
  'output',
  'reasoning',
] as const;
export const currencies = ['CHF', 'USD'] as const;
type Currency = (typeof currencies)[number];
type Totals = Pick<AiUsage, (typeof counters)[number]> & Record<Currency, { nano: bigint; covered: number }>;
type Daily = Totals & Pick<AiUsage, 'fxDay' | 'chfPerUsd'>;
const empty = (): Totals => ({
  CHF: { nano: 0n, covered: 0 },
  USD: { nano: 0n, covered: 0 },
  requests: 0,
  succeeded: 0,
  failed: 0,
  measured: 0,
  input: 0,
  cached: 0,
  output: 0,
  reasoning: 0,
});

// Cache- und Reasoning-Tokens sind bereits in Eingabe bzw. Ausgabe enthalten.
export const tokens = (row: Totals) => row.input + row.output;

/** Erst nach dem Summieren für die Anzeige runden. Auch Kleinstbeträge bleiben sichtbar. */
export function costFormat(locale: string) {
  const format = new Intl.NumberFormat(formatLocale(locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
  return (nano: bigint | number) =>
    nano > 0 && nano < 1000 ? '< ' + format.format(0.000001) : format.format(Number(nano) / 1e9);
}

function addRow(total: Totals, row: AiUsage) {
  for (const field of counters) total[field] += row[field];
  for (const currency of currencies) {
    const nano = currency === 'CHF' ? row.chfNano : row.usdNano;
    if (nano === null || !row.priced) continue;
    total[currency].nano += BigInt(nano);
    total[currency].covered += row.priced;
  }
}

/** Auch frühere Modelle und Tage ohne Aufrufe bleiben im gewählten Zeitraum sichtbar. */
export function summarizeAi({ usage, days, today }: AiReport) {
  const total = empty();
  const byModel = new Map<string, Totals & Pick<AiUsage, 'feature' | 'model'>>();
  const byDay = new Map<string, Daily>();
  const todayRequests = { drafts: 0, highlights: 0, astra: 0 };
  for (let day = addDays(today, 1 - days); day <= today; day = addDays(day, 1)) {
    byDay.set(day, { ...empty(), fxDay: null, chfPerUsd: null });
  }
  for (const row of usage) {
    const { day, feature, model } = row;
    const daily = byDay.get(day);
    if (!daily) continue;
    const key = feature + '/' + model;
    const group = byModel.get(key) ?? { feature, model, ...empty() };
    for (const target of [total, daily, group]) addRow(target, row);
    daily.fxDay ??= row.fxDay;
    daily.chfPerUsd ??= row.chfPerUsd;
    byModel.set(key, group);
    if (day === today) todayRequests[feature] += row.requests;
  }
  return { total, todayRequests, byDay, rows: [...byModel.values()].sort((a, b) => b.requests - a.requests) };
}
