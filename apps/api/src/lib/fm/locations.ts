import type { Frame, Snapshot, GroundPoint } from '@aera/core/fm';
import { stadiumPack } from '@aera/core/fm-stadiums';
import coords from './grounds.json' with { type: 'json' };

type Ground = { id: string; stadium: string; teams: Partial<Record<string, string>> };
const grounds: readonly Ground[] = [
  ...stadiumPack,
  { id: '774', stadium: 'Patrostadion', teams: { '248': 'K Patro Eisden Maasmechelen' } },
  {
    id: '1605',
    stadium: 'Generali Arena',
    teams: { '152': 'Fussballklub Austria Wien', '16273047': 'Young Violets Austria Vienna' },
  },
  { id: '2000187364', stadium: 'Kooi Stadion', teams: { '994': 'SC Cambuur' } },
  { id: '1417', stadium: 'Johan Cruijff ArenA', teams: { '992': 'AFC Ajax' } },
  { id: '2000035806', stadium: 'Gorsey Lane', teams: {} },
];
const index = new Map(grounds.map((g) => [g.id, g]));
const points = new Map(coords.map(({ id, lat, lon, city, region }) => [id, { lat, lon, city, region }]));

// Treat a stadium number as a hint. A second, independent club match is required.
// Only attach public place details to permitted, completed fixtures of the selected team.
export function locateGrounds(raw: Snapshot, visible: Snapshot, clubAllowed: boolean): Frame['places'] {
  const club = raw.clubs.find((c) => c.id === raw.club);
  const entry = club?.stadiumId && index.get(club.stadiumId);
  function point(g: Ground) {
    const position = points.get(g.id);
    if (position) return { ...position, stadium: g.stadium };
  }
  const stadium = entry && club.identity && Object.hasOwn(entry.teams, club.identity) ? entry : undefined;
  const home = stadium && clubAllowed && club?.lat == null && club?.lon == null ? point(stadium) : undefined;
  if (home)
    visible.clubs = visible.clubs.map((c) =>
      c.id === raw.club ? { ...c, lat: home.lat, lon: home.lon } : c,
    );
  const games = new Map<string, GroundPoint>();
  for (const [i, game] of visible.matches.entries()) {
    if (game.day > raw.day || game.homeGoals == null || game.awayGoals == null) continue;
    const original = raw.matches[i];
    if (!original?.stadiumId || original.id !== game.id) continue;
    const ground = index.get(original.stadiumId);
    if (!ground) continue;
    if (game.homeId === raw.team) {
      if (ground !== stadium || !home) continue;
    } else if (
      game.awayId !== raw.team ||
      !(
        Object.values(ground.teams).includes(game.home) ||
        (ground.id === '2000035806' && game.home === 'Warrington Rylands')
      )
    )
      continue;
    const site = point(ground);
    if (site) games.set(game.id, site);
  }
  if (home || games.size) return { home, games: games.size ? Object.fromEntries(games) : undefined };
}
