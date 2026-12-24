import { expect, it } from 'vitest';
import { campaignState, usableCredit } from './growth';

it('rechnet Guthaben so an, dass Stripe den Rest noch belasten kann', () => {
  expect(usableCredit(900, 500)).toBe(500);
  expect(usableCredit(900, 2000)).toBe(900);
  expect(usableCredit(550, 500)).toBe(450);
  expect(usableCredit(900, 0)).toBe(0);
});

it('kennt den Stand einer Aktion', () => {
  const at = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
  const state = (hour: number, ends_at: Date | null = at(12)) =>
    campaignState({ starts_at: at(10), ends_at }, at(hour).getTime());
  expect([state(9), state(10), state(12), state(20, null)]).toEqual(['upcoming', 'live', 'ended', 'live']);
});
