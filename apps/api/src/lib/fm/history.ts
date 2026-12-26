import type { LineupPool, Frame, Section, Snapshot } from '@aera/core/fm';

// This receives only the reader projection. Keep references to the original
// edition so an old table, match or award can always open its source.
export function historySlice(
  frame: Frame,
  area: Section,
  player?: string,
  tracked?: Set<string>,
  worldSeen?: Set<string>,
  analysis?: 'development' | 'datacenter',
): Frame | null {
  const { data: d, editorial: e } = frame;
  if (!e.sections.includes(area)) return null;
  const development = analysis === 'development';
  const dataCenter = analysis === 'datacenter';
  const journey = area === 'journey';
  const profile = area === 'profiles' && !!player && !analysis;
  const people = area === 'community' || area === 'sponsors' || area === 'market';
  const world = area === 'world';
  const honours = journey
    ? d.honours.filter((h) => ['title', 'legend', 'award', 'final'].includes(h.kind))
    : area === 'honours' || world
      ? d.honours
      : profile || area === 'sponsors'
        ? d.honours.filter((h) => h.player && (!profile || h.player === player))
        : [];
  const leaders = new Map<string, Snapshot['stats']>();
  if (world)
    for (const row of d.stats) {
      if (row.kind !== 'league' || row.goals == null) continue;
      const key = JSON.stringify([d.season, row.team, row.player]);
      if (worldSeen?.has(key)) continue;
      worldSeen?.add(key);
      const top = leaders.get(row.team);
      if (!top || top[0]!.goals! < row.goals) leaders.set(row.team, [row]);
      else if (top[0]!.goals === row.goals) top.push(row);
    }
  const ownTeams = new Set([d.team]);
  if (dataCenter || development || journey)
    for (const p of d.players) if (p.club === d.club && p.team) ownTeams.add(p.team);
  const stats =
    dataCenter || development || journey
      ? d.stats.filter((s) => s.kind === 'league' && ownTeams.has(s.team))
      : profile
        ? d.stats.filter((s) => s.player === player)
        : world
          ? [...leaders.values()].flat()
          : people
            ? d.stats.filter(
                (s) =>
                  tracked?.has(s.player) &&
                  (s.kind === 'league' || (area === 'sponsors' && s.kind === 'international')),
              )
            : [];
  const names = new Set([...honours.map((h) => h.player), ...stats.map((s) => s.player)]);
  const players =
    development || dataCenter || journey
      ? d.players
          .filter((p) => p.club === d.club || p.team === d.team || (journey && names.has(p.id)))
          .map(({ id, team, name, position, attributes, value, club, group, captain }) => ({
            id,
            team,
            name,
            position,
            club,
            ...(journey ? { group, captain } : {}),
            ...(development ? { attributes, value } : {}),
          }))
      : profile
        ? d.players.filter((p) => p.id === player)
        : area === 'sponsors'
          ? d.players.filter((p) => tracked?.has(p.id))
          : d.players
              .filter((p) => area === 'squad' || (people ? tracked?.has(p.id) : names.has(p.id)))
              .map(({ id, name, team, position, value }) => ({
                id,
                name,
                team,
                position,
                value: area === 'market' ? value : undefined,
              }));
  const matches: Snapshot['matches'] = [];
  if (profile || area === 'journey' || area === 'season' || area === 'squad' || area === 'club') {
    for (const m of d.matches) {
      if (
        profile &&
        !m.events.some((x) => x.player === player) &&
        !m.performances.some((x) => x.player === player)
      )
        continue;
      if (area === 'squad' && !dataCenter && !m.formation) continue;
      if (
        (area === 'journey' || area === 'squad' || area === 'club') &&
        m.homeId !== d.team &&
        m.awayId !== d.team
      )
        continue;
      const { id, day, competitionId, competition, stage, home, homeId, away, awayId, homeGoals, awayGoals } =
        m;
      matches.push({
        id,
        day,
        competitionId,
        competition,
        stage,
        home,
        homeId,
        away,
        awayId,
        homeGoals,
        awayGoals,
        advancesTo: m.advancesTo,
        stadium: journey || area === 'season' || area === 'club' ? m.stadium : undefined,
        video: journey || area === 'club' ? m.video : undefined,
        xg: dataCenter ? m.xg : undefined,
        shots: dataCenter ? m.shots : undefined,
        formation: area === 'squad' && !dataCenter ? m.formation : undefined,
        events: profile
          ? m.events.filter((x) => x.player === player)
          : area === 'squad' && !dataCenter
            ? m.events.filter((x) => x.type === 'start')
            : [],
        performances: profile ? m.performances.filter((x) => x.player === player) : [],
      });
    }
  }
  return {
    ...frame,
    stadiumPhotos: journey || area === 'club' ? frame.stadiumPhotos : undefined,
    teamMatches: frame.teamMatches?.filter((row) =>
      row.player ? players.some((p) => p.id === row.player) : journey || area === 'club',
    ),
    editorial: {
      ...e,
      portraits: e.portraits?.filter((row) => players.some((p) => p.id === row.player)),
      ground: journey || area === 'club' ? e.ground : undefined,
      venues: journey || area === 'club' ? e.venues : undefined,
      afterword: journey ? e.afterword : undefined,
      favourites: journey ? e.favourites : undefined,
      headline: journey ? e.headline : '',
      teaser: '',
      story: '',
      paper: '',
      source: '',
      correction: '',
      video: area === 'honours' || journey ? e.video : '',
    },
    data: {
      ...d,
      players,
      stats,
      honours,
      matches,
      clubs: world ? d.clubs : d.clubs.filter((c) => c.id === d.club),
      finances: area === 'club' ? d.finances : [],
      history: profile ? d.history.filter((r) => r.player === player) : [],
      transfers: area === 'market' ? d.transfers : [],
      tables: journey
        ? d.tables.filter((row) => row.team === d.team)
        : area === 'season' || world
          ? d.tables
          : [],
    },
  };
}

/** Accumulate in descending save order. No private data or attributes in team templates. */
export function lineupHistory() {
  const teams: LineupPool['teams'] = [];
  const players = new Map<string, LineupPool['players'][number]>();
  const allowed = new Set<string>();
  const add = ({ data: d, editorial: e, id, day }: Frame) => {
    if (!e.sections.includes('lineup')) return;
    allowed.add(id);
    if (!d.players.length) return;
    const ratings = new Map(
      d.stats
        .filter((s) => s.kind === 'league' && s.rating != null)
        .map((s) => [s.player + '|' + s.team, s.rating!]),
    );
    for (const { id, name, position, team } of d.players) {
      const current = { player: { id, name, position }, rating: ratings.get(id + '|' + team) ?? -1, day };
      const row = players.get(id);
      if (!row) players.set(id, { current, best: current });
      else if (row.best.rating < current.rating) row.best = current;
    }
    const team = d.players.filter((p) => p.team === d.team);
    const start = d.matches
      .filter((m) => m.day <= day && (m.homeId === d.team || m.awayId === d.team))
      .sort((a, b) => b.day.localeCompare(a.day))
      .find((m) => m.events.filter((x) => x.type === 'start').length >= 11);
    const starters = start?.events.filter((x) => x.type === 'start').map((x) => x.player) ?? [];
    const own = new Set(team.map((p) => p.id));
    teams.push({
      id,
      day,
      name: d.clubs.find((c) => c.id === d.club)?.name ?? '–',
      players: [...new Set([...starters.filter((p) => own.has(p)), ...team.map((p) => p.id)])].slice(0, 11),
    });
  };
  return {
    add,
    players,
    allowed,
    view: (): LineupPool => ({ teams: teams.reverse(), players: [...players.values()] }),
  };
}
