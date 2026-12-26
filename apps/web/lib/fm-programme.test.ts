import { expect, it } from 'vitest';
import { edition, type Frame } from '@aera/core/fm';
import { season } from '../../../packages/core/test/fm-fixture';
import { grounds, playerDirectory, sideTable, spells } from './fm-programme';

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
