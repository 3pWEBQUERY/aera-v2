import { expect, it } from 'vitest';
import { edition, viewEnabled, type Frame } from '@aera/core/fm';
import { season } from '../../../packages/core/test/fm-fixture';
import {
  development,
  distinctions,
  foldName,
  performances,
  recordOf,
  register,
  results,
  sideOf,
  spell,
  travel,
} from './fm-analysis';

function issue(episode: number): Frame {
  const data = season(episode);
  return {
    id: String(episode),
    lineage: String(episode),
    episode,
    day: data.day,
    season: data.season,
    revision: 1,
    imported_at: '',
    release_at: null,
    withdrawn_at: null,
    editorial: edition.parse({}),
    data,
  };
}
it('counts one result per match and season, from the club perspective only', () => {
  const a = issue(8),
    b = issue(21),
    c = issue(22);
  const game = b.data.matches[0]!;
  b.data.matches = [
    a.data.matches[0]!,
    { ...game, homeId: '20', awayId: '10', homeGoals: 1, awayGoals: 1 },
    { ...game, id: 'foreign', homeId: '30', awayId: '40' },
    { ...game, id: 'pending', homeGoals: undefined, awayGoals: undefined },
  ];
  c.data.matches[0]!.id = 'm8';
  expect(recordOf(results([a, b, c]))).toEqual({
    count: 3,
    wins: 2,
    losses: 0,
    draws: 1,
    ppg: 7 / 3,
    scored: 5,
    conceded: 3,
  });
  expect(sideOf({ ...game, homeId: undefined }, b.data)).toBe(0);
  expect(sideOf({ ...game, homeId: '20' }, b.data)).toBeUndefined();
  expect(recordOf(results([])).ppg).toBeUndefined();
  c.editorial.sections = ['squad'];
  expect(results([c])).toHaveLength(0);
});
it('keeps distinct players, repeated clubs and award seasons separate', () => {
  const a = issue(8),
    b = issue(21),
    c = issue(22);
  a.data.honours = b.data.honours;
  c.data.honours = b.data.honours;
  expect(distinctions([a, b, c])).toHaveLength(2);
  const names = register([a, b, c]).filter((x) => x.player.name === 'Luca Kern');
  expect(names).toHaveLength(2);
  expect(names[0]!.clubs.size).toBe(2);
  expect(foldName(' GÄRTNER ')).toBe('gartner');
  expect(travel([a, b])).toBeUndefined();
  expect(travel([a, c])).toBeGreaterThan(650);
  expect(travel([a, c, b])).toBeGreaterThan(1300);
  delete c.data.clubs[1]!.lon;
  expect(travel([a, c, b])).toBeUndefined();
  expect(spell([a, c, b], true)).toEqual([b]);
});
it('compares only unambiguous league counters in the same spell and never subtracts ratings', () => {
  const a = issue(8),
    b = issue(21);
  const stats = () => performances(b, a).squad[1]!.stats;
  expect(stats()).toMatchObject({
    goals: 1,
    minutes: 812,
    assists: 3,
    goals90: 90 / 812,
    contributions90: 360 / 812,
  });
  expect(stats().rating).toBeUndefined();
  expect(performances(b).squad[1]!.stats.rating).toBe(6.6);
  b.data.stats[1]!.minutes = 45;
  expect(stats().goals90).toBeUndefined();
  b.data.stats[1]!.goals = 0;
  expect(stats().goals).toBeUndefined();
  a.data.stats.push(a.data.stats[1]!);
  expect(stats()).toEqual({});
  a.data.stats.pop();
  b.data.station = 'other';
  expect(stats()).toEqual({});
  expect(performances(issue(22), b).squad[1]!.stats).toEqual({});
});
it('does not count a newly available field as growth or reveal unshared values', () => {
  const a = issue(8),
    b = issue(21);
  const p = b.data.players[1]!;
  p.attributes = { pace: 16, passing: 13, heading: 18 };
  const row = (metric: 'total' | 'pace' | 'marketValue') =>
    development([a, b], metric).find((r) => r.player.id === p.id)!;
  expect(row('total')).toMatchObject({ start: 27, finish: 29, change: 2 });
  expect(row('pace').change).toBe(3);
  expect(row('marketValue').finish).toBeUndefined();
  b.editorial.sections.push('fees');
  expect(row('marketValue').change).toBeUndefined();
  a.editorial.sections.push('fees');
  expect(row('marketValue').change).toBe(808000);
  a.editorial.sections = ['squad'];
  expect(row('total').change).toBeUndefined();
  expect(row('pace').start).toBeUndefined();
  expect(development([b], 'pace')[0]!.change).toBeUndefined();
});

it('keeps optional views subordinate to the published sections', () => {
  const e = edition.parse({});
  expect(viewEnabled(e, 'datacenter')).toBe(true);
  expect(viewEnabled(e, 'practiceManager')).toBe(true);
  e.views = ['datacenter', 'practiceManager'];
  expect(viewEnabled(e, 'development')).toBe(false);
  e.sections = ['community'];
  expect(viewEnabled(e, 'practiceManager')).toBe(false);
  expect(viewEnabled(e, 'datacenter')).toBe(false);
  expect(edition.safeParse({ views: ['unexpected'] }).success).toBe(false);
});
it('keeps separate youth teams out of first-team manager scoring', () => {
  const a = issue(8),
    b = issue(21);
  for (const f of [a, b]) {
    f.data.players[1]!.team = 'U19';
    f.data.players[1]!.group = 'U19';
    f.data.stats[1]!.team = 'U19';
  }
  const { squad, club } = performances(b, a);
  expect(squad.some((x) => x.player.id === 'p1')).toBe(false);
  expect(club.find((x) => x.player.id === 'p1')?.stats.minutes).toBe(812);
  expect(development([a, b], 'total').find((x) => x.player.id === 'p1')?.change).toBe(0);
});

it('tracks loans from the managed club while respecting profile visibility', () => {
  const f = issue(8);
  const player = f.data.players[1]!;
  player.club = 'other';
  player.team = 'other-team';
  const visible = () => development([f], 'total').some((row) => row.player.id === player.id);
  player.loan = 'other club';
  expect(visible()).toBe(false);
  player.loan = f.data.clubs.find((c) => c.id === f.data.club)!.name;
  expect(visible()).toBe(true);
  f.editorial.sections = ['squad'];
  expect(visible()).toBe(false);
});

it('plots real league snapshots without mixing seasons, teams or reset counters', () => {
  const a = issue(8),
    b = issue(21);
  const row = (end: Frame) => development([a, end], 'minutes').find((r) => r.player.id === 'p1')!;
  expect(row(b).values).toEqual([45, 857]);
  expect(row(b).change).toEqual(812);
  expect(row(issue(22)).change).toBeUndefined();
  b.data.stats[1]!.minutes = 10;
  expect(row(b).change).toBeUndefined();
});
