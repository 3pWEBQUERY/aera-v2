import type { Frame, Snapshot } from '@aera/core/fm';
import { results, type Fixture } from './fm-analysis';

export function spells(frames: Frame[], byClub = false) {
  const grouped = new Map<string, Frame[]>();
  let key = '',
    number = 0;
  for (const f of frames) {
    if (!f.editorial.sections.includes('journey')) continue;
    const d = f.data,
      identity = JSON.stringify([d.station, d.club, d.team, d.manager]);
    if (key !== identity) number++;
    key = identity;
    const id = byClub ? d.club : String(number);
    const list = grouped.get(id) ?? [];
    list.push(f);
    grouped.set(id, list);
  }
  return [...grouped.values()];
}
export function playerDirectory(groups: Frame[][]) {
  type Line = Snapshot['stats'][number];
  type Member = {
    frame: Frame;
    player: Snapshot['players'][number];
    spells: Set<number>;
    league: Map<string, Line>;
    first: string;
    last: string;
  };
  const people = new Map<string, Member>();
  groups.forEach((frames, index) => {
    for (const f of frames) {
      const d = f.data;
      if (!f.editorial.sections.some((k) => k === 'profiles' || k === 'squad')) continue;
      const league = new Map(
        d.stats.filter((s) => s.kind === 'league').map((s) => [JSON.stringify([s.player, s.team]), s]),
      );
      for (const player of d.players) {
        if (player.team !== d.team && player.club !== d.club) continue;
        const id = player.id;
        const m: Member = people.get(id) ?? {
          player,
          frame: f,
          spells: new Set(),
          league: new Map(),
          first: f.day,
          last: f.day,
        };
        const team = player.team ?? d.team;
        const stat = league.get(JSON.stringify([id, team]));
        if (stat) m.league.set(JSON.stringify([f.season, team]), stat);
        m.player = player;
        m.frame = f;
        m.last = f.day;
        m.spells.add(index);
        people.set(id, m);
      }
    }
  });
  return [...people.values()]
    .map(({ league, ...m }) => {
      const sum = (k: 'goals' | 'appearances') => {
        const values = [...league.values()].map((s) => s[k]);
        return values.length && values.every((v) => v != null)
          ? values.reduce((a, b) => a + b, 0)
          : undefined;
      };
      return { ...m, goals: sum('goals'), appearances: sum('appearances') };
    })
    .sort((a, b) => (b.appearances ?? -1) - (a.appearances ?? -1) || a.player.id.localeCompare(b.player.id));
}
export function grounds(frames: Frame[], video = false) {
  const stadiums = new Map<string, { stadium: string; home: string; games: ReturnType<typeof results> }>();
  for (const g of results(frames)) {
    const stadium = g.m.stadium?.trim();
    if (!stadium || (video && !g.m.video)) continue;
    const key = JSON.stringify([stadium, g.m.homeId ?? g.m.home]);
    const row = stadiums.get(key) ?? { stadium, home: g.m.home, games: [] };
    row.games.push(g);
    stadiums.set(key, row);
  }
  return [...stadiums.values()].sort((a, b) => b.games.length - a.games.length);
}
export function sideTable(games: Fixture[], away: boolean) {
  const rows = new Map<
    string,
    {
      team: string;
      name: string;
      played: number;
      won: number;
      drawn: number;
      lost: number;
      points: number;
      for: number;
      against: number;
    }
  >();
  for (const m of games) {
    if (m.homeGoals == null || m.awayGoals == null) continue;
    const name = away ? m.away : m.home,
      team = (away ? m.awayId : m.homeId) ?? name;
    const scored = away ? m.awayGoals : m.homeGoals,
      conceded = away ? m.homeGoals : m.awayGoals;
    const row = rows.get(team) ?? {
      team,
      name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      for: 0,
      against: 0,
      points: 0,
    };
    row.played++;
    row.for += scored;
    row.against += conceded;
    if (scored > conceded) row.won++;
    else if (scored === conceded) row.drawn++;
    else row.lost++;
    row.points = 3 * row.won + row.drawn;
    rows.set(team, row);
  }
  return [...rows.values()]
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.for - b.against - (a.for - a.against) ||
        b.for - a.for ||
        a.name.localeCompare(b.name),
    )
    .map((row, i) => ({ ...row, position: i + 1 }));
}
