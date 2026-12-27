import { expect, it } from 'vitest';
import { season } from '../../../packages/core/test/fm-fixture';
import { scorebook, clubTeams, teamOf, strongest } from './fm-scorebook';

it('zeigt die Werte des eigenen Teams auch bei Freundschaftsspielen der Reserve', () => {
  const s = season();
  const p = s.players[0]!;
  p.team = 'B';
  s.stats.push({
    player: p.id,
    team: 'B',
    kind: 'non_competitive',
    starts: 1,
    appearances: 1,
    minutes: 90,
    goals: 0,
    rating: 7.3,
  });
  const read = scorebook(s);
  expect(read.read(p.id)).toMatchObject({
    kind: 'non_competitive',
    appearances: 1,
    minutes: 90,
    starts: 1,
    goals: 0,
    rating: 7.3,
  });
  expect(read.read(p.id, 'league')).toBeUndefined();
  expect(read.read(p.id, 'reports')).toBeUndefined();
  expect(read.read(p.id)?.assists).toBeUndefined();
  expect(strongest(p)[0]).toBe('passing');
});
it('zählt eine Gesamtzeile nicht zu Ligawerten hinzu und trennt auch bei gleichem Namen die Spieler', () => {
  const s = season();
  s.stats.push({ ...s.stats[0]!, kind: 'overall', appearances: 3, minutes: 225 });
  const book = scorebook(s);
  expect(book.read('p0')?.appearances).toBe(3);
  expect(book.read('p0', 'league')?.appearances).toBe(1);
  expect(book.read('p3')?.minutes).toBe(45);
  expect(book.read('p3', 'overall')).toBeUndefined();
  s.stats.push({ ...s.stats[0]! });
  expect(scorebook(s).read('p0', 'league')).toBeUndefined();
});
it('nutzt nur belegte Einsätze aus Spielberichten und zählt Einwechslung und Leistungszeile einmal', () => {
  const s = season();
  s.stats = [];
  const m = {
    ...s.matches[0]!,
    day: s.day,
    homeId: s.team,
    awayId: 'other',
    homeGoals: 1,
    awayGoals: 0,
    events: [{ type: 'in' as const, player: 'p1', minute: 55 }],
    performances: [
      { player: 'p1', minutes: 35, goals: 1, rating: 8 },
      { player: 'p0', minutes: 0, goals: 0 },
    ],
  };
  s.matches = [m, { ...m, id: 'b', homeId: 'elsewhere' }];
  expect(scorebook(s).read('p1')).toMatchObject({
    kind: 'reports',
    starts: 0,
    appearances: 1,
    minutes: 35,
    goals: 1,
    rating: 8,
  });
  expect(scorebook(s).read('p0')).toBeUndefined();
  s.matches.push({ ...m, id: 'c', events: [{ type: 'start', player: 'p1' }], performances: [] });
  const row = scorebook(s).read('p1');
  expect(row).toMatchObject({ starts: 1, appearances: 2 });
  expect(row?.minutes).toBeUndefined();
  expect(row?.goals).toBeUndefined();
  expect(row?.rating).toBeUndefined();
});
it('unterscheidet die Spiele der Mannschaften desselben Vereins', () => {
  const s = season();
  const p = s.players.at(-1)!;
  p.team = 'other';
  const m = {
    ...s.matches[0]!,
    home: s.clubs.find((c) => c.id === s.club)!.name,
    homeId: p.team,
    awayId: 'opp',
  };
  s.matches.push(m);
  const groups = clubTeams(s);
  expect(groups.get(p.team)).toBe('U21');
  expect(teamOf(m, s, groups)).toEqual({ id: p.team, side: 0 });
  expect(teamOf({ ...m, homeId: 'unknown' }, s, groups)).toBeUndefined();
});
