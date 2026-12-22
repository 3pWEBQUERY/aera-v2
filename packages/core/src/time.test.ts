import { expect, it } from 'vitest';
import { addDays, addMonths, fromLocal, monthDays, toLocal } from './time';

const ZURICH = 'Europe/Zurich';

it('rechnet Winterzeit, Sommerzeit und andere Zonen um', () => {
  expect(fromLocal('2026-12-24', '18:00', ZURICH).toISOString()).toBe('2026-12-24T17:00:00.000Z');
  expect(fromLocal('2026-07-01', '00:30', ZURICH).toISOString()).toBe('2026-06-30T22:30:00.000Z');
  expect(fromLocal('2026-12-24', '18:00', 'America/New_York').toISOString()).toBe('2026-12-24T23:00:00.000Z');
  expect(toLocal('2026-06-30T22:30:00Z', ZURICH)).toEqual({ day: '2026-07-01', time: '00:30' });
});

it('kommt mit den Tagen der Zeitumstellung zurecht', () => {
  for (const [day, time] of [
    ['2026-03-29', '01:30'],
    ['2026-03-29', '03:30'],
    ['2026-10-25', '01:30'],
    ['2026-10-25', '04:00'],
  ] as const) {
    expect(toLocal(fromLocal(day, time, ZURICH), ZURICH)).toEqual({ day, time });
  }
  // 02:30 gibt es an diesem Tag nicht.
  expect(toLocal(fromLocal('2026-03-29', '02:30', ZURICH), ZURICH).day).toBe('2026-03-29');
});

it('füllt ein Kalenderblatt mit ganzen Wochen', () => {
  const december = monthDays('2026-12');
  expect([december[0], december.at(-1), december.length]).toEqual(['2026-11-30', '2027-01-03', 35]);
  // Februar 2027 beginnt am Montag und hat genau vier Wochen.
  expect(monthDays('2027-02')).toHaveLength(28);
  expect([addMonths('2026-12', 1), addMonths('2026-01', -1), addDays('2026-12-31', 1)]).toEqual([
    '2027-01',
    '2025-12',
    '2027-01-01',
  ]);
});
