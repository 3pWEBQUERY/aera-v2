import type { AiReport, AiUsage } from '@aera/core/ai';
import { describe, expect, it } from 'vitest';
import { summarizeAi, tokens } from './admin-ai';

const report: AiReport = {
  days: 7,
  today: '2026-03-30',
  keyConfigured: true,
  catalogAvailable: true,
  models: ['new'],
  settings: [],
  usage: [],
};
const usage: AiUsage = {
  feature: 'drafts',
  day: report.today,
  model: 'new',
  requests: 1,
  succeeded: 1,
  failed: 0,
  measured: 1,
  input: 100,
  cached: 70,
  output: 25,
  reasoning: 10,
};

describe('KI-Verbrauch', () => {
  it('behält alle UTC-Tage auch ohne Nutzung und über die Zeitumstellung hinweg', () => {
    const { byDay, rows, total } = summarizeAi(report);
    expect([...byDay.keys()]).toEqual([
      '2026-03-24',
      '2026-03-25',
      '2026-03-26',
      '2026-03-27',
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
    ]);
    expect(rows).toEqual([]);
    expect(total.requests).toBe(0);
  });

  it('zählt frühere Modelle und fehlgeschlagene Anfragen, ohne Cache oder Reasoning doppelt zu berechnen', () => {
    const { total, rows, todayRequests, byDay } = summarizeAi({
      ...report,
      usage: [
        usage,
        { ...usage, model: 'old' },
        { ...usage, feature: 'highlights' },
        { ...usage, day: '2026-03-24', succeeded: 0, failed: 1 },
        { ...usage, day: '2026-03-23' },
      ],
    });
    expect(tokens(total)).toBe(500);
    expect(total).toMatchObject({ requests: 4, succeeded: 3, failed: 1, cached: 280, reasoning: 40 });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ feature: 'drafts', model: 'new', requests: 2 });
    expect(todayRequests).toEqual({ drafts: 2, highlights: 1 });
    expect(byDay.get('2026-03-24')?.requests).toBe(1);
  });
});
