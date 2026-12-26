import { snapshot } from '../src/fm';
// Fixtures stay outside exports and production routes.
export function season(episode = 8, world = 'river') {
  const later = episode >= 21,
    next = episode > 21;
  const day = next ? '2028-08-20' : later ? '2027-12-24' : '2027-08-08';
  const club = next ? 'harbor' : 'river',
    team = next ? '20' : '10';
  const names = [
    'Luca Kern',
    'Nico Blum',
    'Emil Wild',
    'Luca Kern',
    'Leo Gärtner',
    'Ben Meier',
    'Juri Held',
    'Alex Zeller',
    'Lio Frei',
    'Mika Ort',
    'Elia Schmid',
    'Tom Brunner',
    'Jan Haller',
    'Valentin Winterhalder',
  ];
  const players = names.map((name, i) => ({
    id: 'p' + i,
    name,
    born: 2004 + (i % 6) + '-02-02',
    position: i === 0 ? 'GK' : i < 5 ? 'DC' : i < 8 ? 'MC' : 'ST',
    team: i === 13 && later ? '20' : team,
    club: i === 13 && later ? 'harbor' : club,
    group: i > 10 ? 'U21' : '1',
    generated: i === 1,
    loan: i === 10 ? 'FC Nord' : undefined,
    attributes: { pace: 12 + (i % 5), passing: 14 },
    wage: 1200,
    value: later ? 820000 : 12000,
    contract: '2029-06-01',
  }));
  const stats = players.map((p, i) => ({
    player: p.id,
    team: p.team,
    kind: 'league',
    minutes: 45 + (later ? ([336, 812, 570][i] ?? 420) : 0),
    goals: later ? i + 1 : i === 1 ? 1 : 0,
    assists: later ? 3 : 0,
    appearances: later ? 12 : 1,
    rating: 6.5 + i * 0.1,
  }));
  return snapshot.parse({
    format: 'ovateo.fm/1',
    build: '26.3.2+2329565',
    parser: 'ovateo/1',
    schema: '42',
    game: 'FM26',
    world,
    season: next ? '2028/29' : '2027/28',
    day,
    club,
    team,
    manager: next ? 'Lou Suter' : 'Dani Schmid',
    station: next ? '2' : '1',
    league: 'Liga Nord',
    players,
    stats,
    clubs: [
      { id: 'river', name: 'FC Flussstadt', country: 'Schweiz', stadium: 'Auenpark', lat: 47.4, lon: 8.1 },
      { id: 'harbor', name: 'SV Hafen', country: 'Deutschland', stadium: 'Hafenfeld', lat: 53.5, lon: 9.9 },
    ],
    matches: [
      {
        id: 'm' + episode,
        day,
        home: next ? 'SV Hafen' : 'FC Flussstadt',
        away: 'Eintracht Süd',
        homeGoals: 2,
        awayGoals: 1,
        homeId: team,
        competition: 'Liga Nord',
        formation: '4-3-3',
        events: [
          { minute: 34, player: 'p1', type: 'goal' },
          { minute: 79, player: 'p2', type: 'goal' },
        ],
        performances: [{ player: 'p1', minutes: 87, rating: 8.1, goals: 1 }],
        xg: [1.6, 0.7],
        shots: [12, 4],
      },
    ],
    tables: [
      {
        team,
        name: next ? 'SV Hafen' : 'FC Flussstadt',
        competition: 'Liga Nord',
        position: 1,
        points: later ? 28 : 3,
        played: later ? 12 : 1,
        for: 10,
        against: 4,
        won: 1,
      },
      { team: '12', name: 'Eintracht Süd', competition: 'Liga Nord', position: 2, points: 0, played: 1 },
    ],
    transfers: later ? [{ day, player: 'p13', from: 'FC Flussstadt', to: 'SV Hafen', fee: 69000 }] : [],
    honours: later ? [{ kind: 'record', title: 'Winterrekord', player: 'p1' }] : [],
    finances: [{ month: day, budget: 123456 }],
    coverage: { players: 'editorial', stats: 'editorial', matches: 'editorial' },
  });
}
