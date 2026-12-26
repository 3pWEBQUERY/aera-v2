import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { edition, type Frame } from '@aera/core/fm';
import { season } from '../../../packages/core/test/fm-fixture';
import { itinerary, mapLayout } from './fm-atlas';
import { staffRows } from './fm-staff';
import { grounds, playerDirectory, sideTable, spells } from './fm-programme';

it('zeichnet für jeden hinterlegten Spielort auch die zugehörige Region', () => {
  const atlas = JSON.parse(readFileSync(new URL('../public/fm-reader/atlas.json', import.meta.url), 'utf8'));
  const grounds = JSON.parse(
    readFileSync(new URL('../../api/src/lib/fm/grounds.json', import.meta.url), 'utf8'),
  ) as { id: string; region: string }[];
  expect(new Set(grounds.map((g) => g.id)).size).toBe(grounds.length);
  for (const g of grounds) expect(atlas[g.region]).toMatch(/^M/);
});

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
it('unterscheidet eine Rückkehr vom ersten Aufenthalt und zählt kumulierte Ligawerte nur einmal', () => {
  const a = issue(8),
    b = issue(21),
    c = issue(22),
    d = issue(23);
  const groups = spells([a, b, c, d, a]);
  expect(groups.map((g) => g.length)).toEqual([2, 2, 1]);
  expect(spells([a, b, c, d, a], true)).toHaveLength(2);
  const players = playerDirectory(spells([a, b, c, d]));
  expect(players.find((p) => p.player.id === 'p1')).toMatchObject({ goals: 4, appearances: 24 });
  expect(players.filter((p) => p.player.name === 'Luca Kern')).toHaveLength(2);
  b.data.stats[1]!.goals = undefined;
  expect(playerDirectory([[a, b]]).find((p) => p.player.id === 'p1')!.goals).toBeUndefined();
  b.editorial.sections = ['journey'];
  expect(playerDirectory([[b]])).toHaveLength(0);
});
it('bindet eine Partie nur einmal an den Spielort und beachtet Freigaben, Zeit und Video', () => {
  const a = issue(8),
    b = issue(21);
  const match = a.data.matches[0]!;
  match.stadium = 'Auenpark';
  b.data.matches = [
    { ...match, video: 'https://youtu.be/test-video?t=12' },
    { ...match, id: 'future', day: '2028-09-20' },
  ];
  expect(grounds([a, b])[0]!.games).toHaveLength(1);
  expect(grounds([a, b], true)).toHaveLength(1);
  b.editorial.sections = ['journey'];
  expect(grounds([a, b], true)).toHaveLength(0);
});
it('berechnet Heim- und Auswärtspunkte getrennt und überspringt offene Partien', () => {
  const game = issue(8).data.matches[0]!;
  const games = [
    game,
    { ...game, homeGoals: 1, awayGoals: 1 },
    { ...game, homeGoals: undefined, awayGoals: undefined },
  ];
  expect(sideTable(games, false)[0]).toMatchObject({
    played: 2,
    points: 4,
    for: 3,
    against: 2,
    won: 1,
    drawn: 1,
  });
  expect(sideTable(games, true)[0]).toMatchObject({
    played: 2,
    points: 1,
    for: 2,
    against: 3,
    lost: 1,
    drawn: 1,
  });
});

it('zeigt Personen getrennt nach Aufgabe aus Altimport und redaktionellen Zeilen', () => {
  const a = staffRows(
    'Alex K. · Coach, Maria Liu · Head Physio, Tim Meier · Director Of Football, Toni · Chief Scout',
  );
  expect(a.people.map((s) => s.category)).toEqual(['coachingFM', 'medicineFM', 'officeFM', 'scoutingFM']);
  const b = staffRows('Müller, Alex · Co-Trainer\nLina Vogt\nRémi D. · Analyse · U21');
  expect(b.people).toHaveLength(3);
  expect(b.people[0]?.name).toBe('Müller, Alex');
  expect(b.people[1]?.role).toBe('');
  expect(b.people[2]?.role).toBe('Analyse · U21');
  const cut = staffRows('A'.repeat(984) + ' · Coach, Abcdef');
  expect(cut.legacy).toBe(true);
  expect(cut.people.length).toBe(1);
});
it('trennt Rückkehr, spielt nur freigegebene Resultate ein und verortet ungeklärte Plätze nicht', () => {
  const a = issue(8),
    b = issue(22),
    c = issue(9);
  a.data.matches[0]!.stadium = 'Auenpark';
  b.data.matches[0]!.stadium = 'Unbekannt';
  c.editorial.sections = ['journey'];
  const plan = itinerary(spells([a, b, c]));
  expect(plan.markers.map((s) => s.number)).toEqual([1, 2, 3]);
  expect(plan.places.length).toBe(2);
  expect(plan.grounds[0]?.tone).toBe('win');
  expect(plan.games.length).toBe(2);
  const map = mapLayout(plan, 330, 360, 1, { x: 0, y: 0 })!;
  const [start, , end] = map.pins;
  expect(start!.origin).toEqual(end!.origin);
  expect(Math.hypot(start!.x - end!.x, start!.y - end!.y)).toBeGreaterThan(34);
  expect(itinerary(spells([a, b, c]), '2').grounds.length).toBe(0);
  a.data.clubs[0]!.lat = undefined;
  expect(mapLayout(itinerary([[a]]), 380, 340, 1, { x: 0, y: 0 })).toBeUndefined();
});
