import { expect, it } from 'vitest';
import { season } from '../test/fm-fixture';
import { carryPictures, edition, portraitStyle, resolvePortraits, snapshot } from './fm';

const base = {
  base: 'blue',
  rules: [
    { scope: 'season', metric: 'goals', minimum: 2, background: 'gold' },
    { scope: 'league', metric: 'appearances', minimum: 1, background: 'bronze' },
  ],
};
it('uses only one matching season row, in priority order, with a manual opt-out', () => {
  const data = season();
  data.stats.push(
    { ...data.stats[1]!, kind: 'overall', goals: 2 },
    { ...data.stats[0]!, team: 'reserve', goals: 8 },
  );
  const style = portraitStyle.parse({ ...base, overrides: [{ player: 'p3', background: 'none' }] });
  const result = resolvePortraits(data, style);
  expect(result.get('p1')).toMatchObject({ background: 'gold', value: 2, rule: 0 });
  expect(result.get('p0')?.background).toBe('bronze');
  expect(result.get('p3')).toEqual({ background: 'none', origin: 'manual' });
  data.stats.push({ ...data.stats[0]! });
  expect(resolvePortraits(data, style).get('p0')?.background).toBe('blue');
  data.stats = [];
  expect(resolvePortraits(data, style).get('p1')?.background).toBe('blue');
});
it('adds only earlier league seasons for the current team, never a second copy of the season', () => {
  const data = season();
  const r = { ...data.stats[1]!, year: 2026, appearances: 99 };
  data.history = [r, { ...r, year: 2027 }, { ...r, year: 2025, team: 'alternate' }, { ...r, kind: 'cup' }];
  const style = portraitStyle.parse({
    rules: [{ scope: 'clubLeague', metric: 'appearances', minimum: 100, background: 'bronze' }],
  });
  expect(resolvePortraits(data, style).get('p1')).toMatchObject({ background: 'bronze', value: 100 });
  data.history.push(r);
  expect(resolvePortraits(data, style).get('p1')?.background).toBe('none');
});
it('retains the design but drops individual assignments for recycled identifiers', () => {
  const before = season(),
    after = season(21);
  after.players[0]!.born = '2003-01-01';
  const e = edition.parse({
    portraitStyle: {
      ...base,
      overrides: [
        { player: 'p0', background: 'gold' },
        { player: 'p1', background: 'red' },
      ],
    },
  });
  const next = carryPictures(before, after, e).portraitStyle!;
  expect(next.overrides).toEqual([{ player: 'p1', background: 'red' }]);
  expect(resolvePortraits(after, next).get('p0')?.background).toBe('bronze');
  expect(resolvePortraits(after, next).get('p1')?.background).toBe('red');
});
it('rejects untrusted backgrounds, ambiguous manual choices and unsupported counters', () => {
  const assignment = { player: 'p1', background: 'gold' };
  for (const invalid of [
    { base: 'url(https://example.test)' },
    { base: '55933859-2dea-47b6-8a08-20dcb3402ca5' },
    { overrides: [assignment, assignment] },
    ...[
      { minimum: 0 },
      { minimum: 0.1 },
      { metric: 'rating', minimum: 11 },
      { metric: 'wage' },
      { scope: 'clubLeague', metric: 'rating' },
    ].map((change) => ({ rules: [{ ...base.rules[0], ...change }] })),
  ])
    expect(portraitStyle.safeParse(invalid).success).toBe(false);
  const data = season();
  data.stats[0]!.passes = 30;
  data.stats[0]!.completed = 31;
  expect(snapshot.safeParse(data).success).toBe(false);
});
it('evaluates fractional thresholds and does not add cup or friendly data to an overall tally', () => {
  const data = season();
  data.stats.push(
    { ...data.stats[1]!, kind: 'overall', expectedGoals: 1.33, goals: 1, assists: 1 },
    { ...data.stats[1]!, kind: 'non_competitive', goals: 9 },
  );
  const style = portraitStyle.parse({
    rules: [
      { scope: 'season', metric: 'contributions', minimum: 3, background: 'red' },
      { scope: 'season', metric: 'expectedGoals', minimum: 1.33, background: 'silver' },
    ],
  });
  expect(resolvePortraits(data, style).get('p1')).toEqual({
    background: 'silver',
    origin: 'rule',
    value: 1.33,
    rule: 1,
  });
});

it('keeps friendlies separate and re-evaluates thresholds without changing an older edition', () => {
  const early = season();
  const later = season(21);
  const player = early.stats[1]!;
  early.stats = [{ ...player, kind: 'non_competitive', goals: 4, assists: 1 }];
  const style = portraitStyle.parse({
    base: 'bronze',
    rules: [
      { scope: 'season', metric: 'contributions', minimum: 5, background: 'gold' },
      { scope: 'non_competitive', metric: 'goals', minimum: 4, background: 'red' },
    ],
  });
  expect(resolvePortraits(early, style).get('p1')).toMatchObject({ background: 'red', rule: 1, value: 4 });
  expect(resolvePortraits(later, style).get('p1')).toMatchObject({ background: 'gold', rule: 0, value: 5 });
  expect(resolvePortraits(later, { ...style, hidden: true }).size).toBe(0);
  expect(resolvePortraits(early, style).get('p1')?.background).toBe('red');
  delete later.stats[1]!.assists;
  expect(resolvePortraits(later, style).get('p1')?.background).toBe('bronze');
});
