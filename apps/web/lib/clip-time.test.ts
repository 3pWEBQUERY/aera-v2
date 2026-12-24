import { expect, it } from 'vitest';
import { clock, exactClock, parseClock } from './clip-time';

it('zeigt und liest Stellen in einem Video', () => {
  expect([clock(65_400), clock(3_725_000), clock(0)]).toEqual(['1:05', '1:02:05', '0:00']);
  expect([exactClock(65_340), exactClock(59_960)]).toEqual(['1:05.3', '1:00.0']);
  for (const ms of [0, 4900, 65_300, 3_725_000]) expect(parseClock(exactClock(ms))).toBe(ms);
  expect([parseClock('65,5'), parseClock(' 2:03 ')]).toEqual([65_500, 123_000]);
  expect(['', 'x', '1:75', '1:2:3:4'].map(parseClock)).toEqual([null, null, null, null]);
});
