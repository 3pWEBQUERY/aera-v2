import { expect, it } from 'vitest';
import { goalPercent, goalState } from './goals';

it('rundet den Fortschritt ab, damit 100 Prozent erst am Ziel stehen', () => {
  const at = (raised_minor: number) => goalPercent({ raised_minor, target_minor: 100_000 });
  expect([0, 99_999, 100_000, 125_000].map(at)).toEqual([0, 99, 100, 125]);
});

it('beendet ein Ziel mit seinem letzten Tag oder von Hand', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const [before, after] = [new Date('2026-12-24T11:59:00Z'), new Date('2026-12-24T12:01:00Z')];
  expect(goalState({ ends_at: null, closed_at: null }, now)).toBe('running');
  expect(goalState({ ends_at: after, closed_at: null }, now)).toBe('running');
  expect(goalState({ ends_at: before, closed_at: null }, now)).toBe('ended');
  expect(goalState({ ends_at: after, closed_at: before }, now)).toBe('ended');
});
