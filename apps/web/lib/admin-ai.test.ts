import type { AiReport, AiUsage } from '@aera/core/ai';
import { describe, expect, it } from 'vitest';
import { costFormat, summarizeAi, tokens } from './admin-ai';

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
  priced: 1,
  usdNano: '200000',
  chfNano: '160000',
  fxDay: report.today,
  chfPerUsd: 0.8,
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
    expect(total.CHF).toEqual({ nano: 0n, covered: 0 });
    expect(total.USD).toEqual({ nano: 0n, covered: 0 });
  });

  it('summiert Tagespreise vor dem Runden und behält den verwendeten Kurs je Nutzungstag', () => {
    const { total, byDay, rows } = summarizeAi({
      ...report,
      usage: [usage, { ...usage, day: '2026-03-29', fxDay: '2026-03-27', chfPerUsd: 0.9, chfNano: '180000' }],
    });
    expect(total.CHF).toEqual({ nano: 340000n, covered: 2 });
    expect(total.USD).toEqual({ nano: 400000n, covered: 2 });
    expect(rows[0]?.CHF).toEqual(total.CHF);
    expect(byDay.get('2026-03-29')).toMatchObject({ fxDay: '2026-03-27', chfPerUsd: 0.9 });
  });

  it('unterscheidet fehlende Preise und Kurse pro Währung von echten Nullbeträgen', () => {
    const { total, rows } = summarizeAi({
      ...report,
      usage: [
        { ...usage, requests: 2 },
        { ...usage, model: 'ohne Kurs', chfNano: null, chfPerUsd: null, fxDay: null },
        { ...usage, model: 'ohne Preis', priced: 0, usdNano: null, chfNano: null },
        { ...usage, model: 'kostenlos', usdNano: '0', chfNano: '0' },
      ],
    });
    expect(total.requests).toBe(5);
    expect(total.USD).toEqual({ nano: 400000n, covered: 3 });
    expect(total.CHF).toEqual({ nano: 160000n, covered: 2 });
    expect(rows.find((row) => row.model === 'kostenlos')?.CHF).toEqual({ nano: 0n, covered: 1 });
  });

  it('zeigt auch Kosten unter einem Rappen in der gewählten Sprache', () => {
    expect(costFormat('de')(0n)).toBe('0.00');
    expect(costFormat('de')(2176200n)).toBe('0.002176');
    expect(costFormat('fr')(2176200n)).toBe('0,002176');
    expect(costFormat('de')(999n)).toBe('< 0.000001');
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
    expect(todayRequests).toEqual({ drafts: 2, highlights: 1, astra: 0 });
    expect(byDay.get('2026-03-24')?.requests).toBe(1);
  });
});
