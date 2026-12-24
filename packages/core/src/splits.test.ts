import { describe, expect, it } from 'vitest';
import { shareOut, splitKind } from './splits';

const rule = (id: string, bps: number, creatorId = id) => ({ id, creatorId, bps });

describe('shareOut', () => {
  it('rechnet Anteile am Inhalt vom ganzen Betrag und feste Anteile vom Rest', () => {
    expect(shareOut(891, [{ value: 1, rules: [rule('a', 3000)] }], [rule('b', 1000)])).toEqual([
      { splitId: 'a', creatorId: 'a', amount: 267 },
      { splitId: 'b', creatorId: 'b', amount: 62 },
    ]);
  });
  it('teilt ein Bundle nach dem normalen Preis der Inhalte', () => {
    const items = [
      { value: 1000, rules: [rule('a', 5000)] },
      { value: 3000, rules: [] },
    ];
    expect(shareOut(2000, items, [])).toEqual([{ splitId: 'a', creatorId: 'a', amount: 250 }]);
  });
  it('gibt nie mehr weg, als da ist', () => {
    const shares = shareOut(7, [{ value: 1, rules: [rule('a', 4500), rule('b', 4500)] }], [rule('c', 9000)]);
    expect(shares.reduce((sum, { amount }) => sum + amount, 0)).toBeLessThanOrEqual(7);
    expect(shareOut(-20, [], [rule('c', 9000)])).toEqual([]);
    // Unter einem Rappen bleibt der Anteil beim Creator.
    expect(shareOut(5, [], [rule('c', 1000)])).toEqual([]);
  });
});

it('ordnet jede Erlösart zu', () => {
  expect(['subscription', 'pass', 'bundle', 'booking', 'tip'].map((kind) => splitKind(kind))).toEqual([
    'memberships',
    'posts',
    'products',
    'contact',
    'tips',
  ]);
  expect([splitKind('gift'), splitKind('gift', true), splitKind('neu')]).toEqual([
    'memberships',
    'posts',
    null,
  ]);
});
