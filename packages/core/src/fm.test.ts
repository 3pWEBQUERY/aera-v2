import { describe, it, expect } from 'vitest';
import { season } from '../test/fm-fixture';
import {
  cupTree,
  milestoneIndex,
  seasonStandings,
  type Round,
  film,
  pitchShape,
  managerIntervals,
  type Frame,
  contribution,
  evaluate,
  roundInput,
  points,
  ballot,
  remap,
  snapshot,
  changes,
} from './fm';
const start = season(),
  end = season(21);
const r = roundInput.parse({
  kind: 'scouts',
  title: 'Ligaminuten',
  deadline: '2027-10-01T00:00:00Z',
  players: ['p0', 'p1', 'p2'],
  team: '10',
  target: end.day,
});
const entries = Array.from({ length: 100 }, (_, i) =>
  contribution.parse({ player: i < 7 ? 'p1' : i < 50 ? 'p0' : 'p2' }),
);
describe('Vereinsheft', () => {
  it('verknüpft nur spätere Runden desselben Wettbewerbs mit höchstens zwei Zubringern', () => {
    const data = season();
    const first = { ...data.matches[0]!, day: '2027-08-03', advancesTo: 'final' };
    const last = { ...data.matches[0]!, id: 'final' };
    const second = { ...first, id: 'second' };
    const tree = { ...data, matches: [first, second, last] };
    expect(snapshot.safeParse(tree).success).toBe(true);
    expect(remap(tree, 'final', 'end', 'matches').matches[0]!.advancesTo).toBe('end');
    for (const target of [
      { ...last, competition: 'Cup' },
      { ...last, day: first.day },
      { ...last, id: 'other' },
    ])
      expect(snapshot.safeParse({ ...tree, matches: [first, target] }).success).toBe(false);
    expect(
      snapshot.safeParse({ ...tree, matches: [...tree.matches, { ...first, id: 'third' }] }).success,
    ).toBe(false);
  });
  it('verwendet ausschliesslich Ligadifferenzen der ersten Mannschaft', () => {
    const b = season(21);
    b.stats.push(
      { ...b.stats[0]!, kind: 'cup', minutes: 9999 },
      { ...b.stats[0]!, kind: 'overall', minutes: 10000 },
      { ...b.stats[0]!, team: '12', minutes: 9999 },
    );
    const result = evaluate(r, start, b, entries);
    expect(result.scores.map((s) => s.score)).toEqual([812, 570, 336]);
    expect(result).toMatchObject({ winners: ['p1'], percent: 7, correct: 7, lead: 242 });
    b.stats[0]!.minutes = 1000;
    expect(evaluate(r, start, b, entries).winners).toEqual(['p0']);
    b.stats[0]!.minutes = 857;
    expect(evaluate(r, start, b, [])).toMatchObject({ winners: ['p0', 'p1'], percent: null, lead: 0 });
  });
  it.each(['team', 'counter', 'context', 'target', 'missing'])('blockiert %s', (error) => {
    const b = season(21);
    if (error === 'team') b.players[0]!.team = '99';
    if (error === 'counter') b.stats[0]!.minutes = 3;
    if (error === 'context') b.season = '2029';
    if (error === 'target') b.day = '2027-12-26';
    if (error === 'missing') b.stats.shift();
    expect(() => evaluate(r, start, b, entries)).toThrow(error);
  });
  it('trennt gleiche Namen, sperrt geheime und zusätzliche Felder', () => {
    expect(snapshot.safeParse({ ...start, build: '27.9.9+123' }).success).toBe(false);
    expect(snapshot.safeParse({ ...start, players: [{ ...start.players[0], ca: 170 }] }).success).toBe(false);
    expect(
      snapshot.safeParse({ ...start, players: [{ ...start.players[0], attributes: { pa: 160 } }] }).success,
    ).toBe(false);
    expect(remap(start, 'p1', 'new').matches[0]?.events[0]?.player).toBe('new');
    const b = season(21);
    b.players[0]!.born = '2002-01-01';
    expect(changes(start, b).conflicts).toEqual(['p0']);
  });
  it('ordnet Mannschaften, Vereine, Partien und Wettbewerbe samt Verweisen zu', () => {
    let packet = season();
    packet.matches[0]!.competitionId = 'c1';
    packet.tables[0]!.competitionId = 'c1';
    packet.honours.push({ kind: 'match', match: 'm8', title: 'Jubiläum' });
    packet = remap(packet, '10', 'new-team', 'team');
    expect([
      packet.team,
      packet.players[0]?.team,
      packet.matches[0]?.homeId,
      packet.tables[0]?.team,
      packet.stats[0]?.team,
    ]).toEqual(Array(5).fill('new-team'));
    packet = remap(packet, 'c1', 'new-league', 'competition');
    expect(packet.matches[0]?.competitionId).toBe('new-league');
    expect(packet.tables[0]?.competitionId).toBe('new-league');
    packet = remap(packet, 'm8', 'new-match', 'matches');
    expect(packet.honours[0]?.match).toBe('new-match');
    packet = remap(packet, 'river', 'new-club', 'club');
    expect(packet.players[0]?.club).toBe('new-club');
    expect(() => remap(packet, 'new-club', 'harbor', 'club')).toThrow('identity');
    const reused = season();
    reused.clubs[0]!.name = 'Unbekannter Verein';
    expect(changes(start, reused).references[0]?.value).toBe('club:river');
  });
  it('prüft Kapitän, Quorum und Gleichstand', () => {
    expect(
      points(
        [
          { id: 'p0', score: 2 },
          { id: 'p1', score: 9 },
        ],
        contribution.parse({ players: ['p0', 'p1'], captain: 'p1' }),
        2,
      ),
    ).toBe(20);
    expect(
      ballot(
        { ...r, choices: ['A', 'B'], quorum: 3 },
        [0, 1].map((choice) => contribution.parse({ choice })),
      ),
    ).toMatchObject({ tie: 'creator', quorum: false, winners: [] });
  });
});

it('weist in Zürich die ausgelassene Ortszeit zurück und lässt beide Herbsttermine unterscheiden', async () => {
  const { wallTimes } = await import('./time');
  expect(wallTimes('2027-03-28T02:30', 'Europe/Zurich')).toEqual([]);
  expect(wallTimes('2027-10-31T02:30', 'Europe/Zurich')).toEqual([
    '2027-10-31T00:30:00.000Z',
    '2027-10-31T01:30:00.000Z',
  ]);
  expect(wallTimes('2027-08-10T20:30', 'Europe/Zurich')).toEqual(['2027-08-10T18:30:00.000Z']);
});

it('prüft Videoziele und ordnet nur belegte Zuwächse der gleichen Station zu', () => {
  for (const link of [
    'https://youtu.be/abc?t=60',
    'https://www.youtube.com/watch?v=abc&t=1m20s',
    'https://clips.twitch.tv/Test',
    'https://www.twitch.tv/videos/123?t=1h3m',
  ])
    expect(film.safeParse(link).success).toBe(true);
  for (const link of [
    'https://youtube.com/redirect?q=evil',
    'https://youtu.be/abc?t=-3',
    'https://www.twitch.tv/settings',
  ])
    expect(film.safeParse(link).success).toBe(false);
  expect(pitchShape('4-2-3-1')).toBe('4-2-3-1');
  expect(pitchShape('9-9-9')).toBeUndefined();
  const frames = [
    start,
    end,
    { ...end, manager: 'Neu' },
    { ...end, manager: 'Neu', stats: start.stats },
    { ...end, manager: 'Neu', players: [] },
    { ...end, manager: 'Neu' },
  ].map((data) => ({ data }) as Frame);
  const intervals = managerIntervals(frames, 'p1');
  expect(intervals).toHaveLength(2);
  expect(intervals[0]?.minutes).toBe(812);
  expect(intervals[1]?.minutes).toBeUndefined();
});

it('belegt Debüt, Leihe, Wechsel, Vertrag, Titel und Karriereende ab dem jeweils ersten Stand', () => {
  const initial = structuredClone(start);
  initial.players[0]!.club = 'river';
  const changed = structuredClone(initial);
  Object.assign(changed.players[0]!, {
    club: 'harbor',
    loan: 'river',
    contract: '2031-01-01',
    captain: true,
    awards: ['Auswahl'],
  });
  changed.honours.push({ title: 'Liga', kind: 'title', player: 'p0' });
  changed.stats.push({ ...changed.stats[0]!, kind: 'international', appearances: 1 });
  const last = structuredClone(changed);
  last.players[0]!.retired = true;
  const rows = milestoneIndex(
    [initial, changed, last].map((data, i) => ({ id: 'f' + i, data }) as Frame),
  ).get('p0')!;
  expect(rows.filter((x) => x.kind === 'transfer')).toEqual([expect.objectContaining({ frame: 'f1' })]);
  expect(rows.map((x) => x.kind)).toEqual(
    expect.arrayContaining(['debut', 'contract', 'international', 'captain', 'award', 'title', 'retired']),
  );
  expect(rows.at(-1)?.frame).toBe('f2');
});

it('trennt Saisons, gleichnamige Fans, geteilte Plätze, unveröffentlichte und spätere Wertungen', () => {
  const frames = [
    { id: 'a', season: '27/28' },
    { id: 'b', season: '27/28' },
    { id: 'c', season: '28/29' },
  ];
  const round = (id: string, from: string, to: string, values: number[], kind = 'scouts') =>
    ({
      id,
      snapshot_id: from,
      resolved_id: to,
      published_at: '2028',
      result: {},
      rules: { kind },
      ranking: values.map((points, participant) => ({ name: 'Lou', mine: false, points, participant })),
    }) as Round;
  const rounds = [
    round('first', 'a', 'b', [1, 0, 0]),
    round('second', 'a', 'b', [0, 1, 0]),
    round('third', 'c', 'c', [1]),
    round('fourth', 'c', 'c', [42], 'manager'),
    round('later', 'c', 'd', [50]),
    { ...round('hidden', 'a', 'b', [10]), published_at: null },
  ];
  const result = seasonStandings(rounds, frames);
  expect(result.map((x) => [x.season, x.kind])).toEqual([
    ['27/28', 'scouts'],
    ['28/29', 'scouts'],
    ['28/29', 'manager'],
  ]);
  expect(result[0]?.rows.map((x) => [x.rank, x.points])).toEqual([
    [1, 1],
    [1, 1],
    [3, 0],
  ]);
  expect(result[0]?.rows[0]?.rounds).toEqual(['first', 'second']);
  expect(result[1]?.rows[0]?.points).toBe(1);
});

it('teilt tiefe Pokalbäume auf, erhält jede Begegnung einmal und verwirft ungültige Kanten', () => {
  const games = Array.from({ length: 511 }, (_, index) => {
    const n = index + 1;
    return {
      ...start.matches[0]!,
      id: String(n),
      day: '2027-07-' + String(20 - Math.floor(Math.log2(n))).padStart(2, '0'),
      advancesTo: n === 1 ? undefined : String(Math.floor(n / 2)),
    };
  });
  expect(snapshot.safeParse({ ...start, matches: games }).success).toBe(true);
  const { roots, parents, earlier, later } = cupTree(games);
  const seen: string[] = [];
  function visit(m: (typeof start.matches)[number], depth = 1) {
    expect(depth).toBeLessThanOrEqual(8);
    seen.push(m.id);
    for (const g of parents.get(m.id) ?? []) visit(g, depth + 1);
  }
  roots.forEach((g) => visit(g));
  expect(new Set(seen).size).toBe(511);
  expect(seen).toHaveLength(511);
  expect(earlier.get('128')?.map((x) => x.id)).toEqual(['256', '257']);
  expect(later.get('257')).toBe('1');
  expect(cupTree([games[0]!, { ...games[1]!, competitionId: 'elsewhere' }]).roots).toEqual([]);
  expect(snapshot.safeParse({ ...start, matches: [...games, { ...games[1]!, id: 'third' }] }).success).toBe(
    false,
  );
});
it('wertet bei Positionspunkten die Rolle vor Beginn der Runde und lässt bestehende Runden unverändert', () => {
  const a = season(8),
    b = season(21);
  b.players[1]!.position = 'FW';
  const goal = (goals: number) => ({ minutes: 0, goals, assists: 0, appearances: 0 });
  const rules = roundInput.parse({
    ...r,
    kind: 'manager',
    weights: goal(5),
    positionWeights: { GK: goal(10), D: goal(8), M: goal(6), F: goal(5) },
  });
  const score = () => evaluate(rules, a, b, []).scores.find((p) => p.id === 'p1')?.score;
  expect(score()).toBe(8);
  a.players[1]!.position = undefined;
  expect(score()).toBe(5);
  expect(
    evaluate({ ...rules, positionWeights: undefined }, start, end, []).scores.find((p) => p.id === 'p1')
      ?.score,
  ).toBe(5);
});
