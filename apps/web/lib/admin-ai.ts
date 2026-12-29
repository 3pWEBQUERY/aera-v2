import type { AiReport, AiUsage } from '@aera/core/ai';
import { addDays } from '@aera/core/time';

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
type Totals = Pick<AiUsage, (typeof counters)[number]>;
const empty = (): Totals => ({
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

/** Auch frühere Modelle und Tage ohne Aufrufe bleiben im gewählten Zeitraum sichtbar. */
export function summarizeAi({ usage, days, today }: AiReport) {
  const total = empty();
  const byModel = new Map<string, Omit<AiUsage, 'day'>>();
  const byDay = new Map<string, Totals>();
  const todayRequests = { drafts: 0, highlights: 0 };
  for (let day = addDays(today, 1 - days); day <= today; day = addDays(day, 1)) byDay.set(day, empty());
  for (const row of usage) {
    const { day, feature, model } = row;
    const daily = byDay.get(day);
    if (!daily) continue;
    const key = feature + '/' + model;
    const group = byModel.get(key) ?? { feature, model, ...empty() };
    for (const field of counters) {
      total[field] += row[field];
      daily[field] += row[field];
      group[field] += row[field];
    }
    byModel.set(key, group);
    if (day === today) todayRequests[feature] += row.requests;
  }
  return { total, todayRequests, byDay, rows: [...byModel.values()].sort((a, b) => b.requests - a.requests) };
}
