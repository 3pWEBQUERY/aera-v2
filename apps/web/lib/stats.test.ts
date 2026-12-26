import { expect, it } from 'vitest';
import { analyticsBars, bars, defaultView, readView } from './stats';

it('liest nur bekannte Karten und behält die gewählte Reihenfolge', () => {
  expect(
    readView(
      JSON.stringify({
        visible: ['visits', 'unknown', 'visits', 'post_views'],
        active: 'revenue',
        compare: false,
        style: 'bars',
      }),
    ),
  ).toEqual({ visible: ['visits', 'post_views'], active: undefined, compare: false, style: 'bars' });
  for (const saved of [null, 'broken', 'null', '{"visible":[]}', '{"visible":["old"]}'])
    expect(readView(saved)).toEqual(defaultView);
});

it('führt Tagesstände je Währung auch bis und nach dem letzten Austritt fort', () => {
  const range = {
    from: '2026-03-01',
    to: '2026-03-04',
    series: [
      { day: '2026-03-01', metric: 'mrr', value: 800, currency: 'CHF' },
      { day: '2026-03-02', metric: 'mrr', value: 900, currency: 'EUR' },
      { day: '2026-03-03', metric: 'mrr', value: 0, currency: 'CHF' },
      { day: '2026-03-02', metric: 'churn_bps', value: 2500 },
    ],
  };
  expect(analyticsBars(range, 'mrr', 'CHF').map((b) => b.value)).toEqual([800, 800, 0, 0]);
  expect(analyticsBars(range, 'mrr', 'EUR').map((b) => b.value)).toEqual([0, 900, 900, 900]);
  expect(analyticsBars(range, 'churn_bps').map((b) => b.value)).toEqual([0, 2500, 2500, 2500]);
});

it('summiert Ereignisse je Woche, zeigt bei Beständen aber den letzten Tageswert', () => {
  const range = {
    from: '2026-01-01',
    to: '2026-04-02',
    series: [
      { day: '2026-01-01', metric: 'active_members', value: 1 },
      { day: '2026-03-28', metric: 'active_members', value: 3 },
      { day: '2026-04-01', metric: 'active_members', value: 2 },
      { day: '2026-03-27', metric: 'recovered_payments', value: 1 },
      { day: '2026-03-28', metric: 'recovered_payments', value: 2 },
    ],
  };
  expect(analyticsBars(range, 'active_members').at(-1)).toEqual({ day: '2026-03-27', value: 2 });
  expect(analyticsBars(range, 'recovered_payments').at(-1)).toEqual({ day: '2026-03-27', value: 3 });
});

it('unterscheidet Tage ohne Forumsaktivität vom Mitgliederbestand im Studio', () => {
  const range = {
    from: '2026-03-01',
    to: '2026-03-03',
    series: [{ day: '2026-03-01', metric: 'active_members', value: 3 }],
  };
  expect(bars(range, 'active_members').map((b) => b.value)).toEqual([3, 0, 0]);
  expect(analyticsBars(range, 'active_members').map((b) => b.value)).toEqual([3, 3, 3]);
});
