import type { Frame, Player, Snapshot } from '@aera/core/fm';

export type Route = (section: string, detail?: string, at?: Pick<Frame, 'lineage'>) => string;
export type Fixture = Snapshot['matches'][number];
type Stats = Snapshot['stats'][number];
export const metricNames = [
  'minutes',
  'rating',
  'appearances',
  'starts',
  'goals',
  'assists',
  'goals90',
  'assists90',
  'contributions90',
] as const;
export type Measure = (typeof metricNames)[number];
export type Score = Partial<Record<Measure, number>>;
export const foldName = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').trim();

export function sideOf(m: Fixture, s: Snapshot) {
  const name = s.clubs.find((c) => c.id === s.club)?.name;
  const home = m.homeId != null ? m.homeId === s.team : m.home === name;
  const away = m.awayId != null ? m.awayId === s.team : m.away === name;
  return home === away ? undefined : home ? 0 : 1;
}
export function results(frames: Frame[]) {
  const games = new Map<string, { m: Fixture; f: Frame; side: number; scored: number; conceded: number }>();
  for (const f of frames) {
    if (!f.editorial.sections.includes('matches')) continue;
    for (const m of f.data.matches) {
      const side = sideOf(m, f.data);
      if (side == null || m.homeGoals == null || m.awayGoals == null || m.day > f.day) continue;
      const key = JSON.stringify([f.season, m.id]);
      games.set(key, {
        m,
        f,
        side,
        scored: side ? m.awayGoals : m.homeGoals,
        conceded: side ? m.homeGoals : m.awayGoals,
      });
    }
  }
  return [...games.values()].sort((a, b) => a.m.day.localeCompare(b.m.day));
}
export function recordOf(games: ReturnType<typeof results>) {
  const wins = games.filter((g) => g.scored > g.conceded).length;
  const losses = games.filter((g) => g.scored < g.conceded).length;
  const draws = games.length - wins - losses;
  return {
    wins,
    draws,
    losses,
    count: games.length,
    ppg: games.length ? (3 * wins + draws) / games.length : undefined,
    scored: games.reduce((n, g) => n + g.scored, 0),
    conceded: games.reduce((n, g) => n + g.conceded, 0),
  };
}
export function travel(frames: Frame[]) {
  let distance = 0,
    segments = 0;
  for (let i = 1; i < frames.length; i++) {
    const venue = (s: Snapshot) => s.clubs.find((c) => c.id === s.club);
    const a = venue(frames[i - 1]!.data),
      b = venue(frames[i]!.data);
    if (a?.lat == null || a.lon == null || b?.lat == null || b.lon == null || a.id === b.id) continue;
    const rad = Math.PI / 180;
    const h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    distance += 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
    segments++;
  }
  return segments ? Math.round(distance) : undefined;
}
export function distinctions(frames: Frame[]) {
  const known = new Map<string, { f: Frame; h: Snapshot['honours'][number] }>();
  for (const f of frames) {
    if (!f.editorial.sections.includes('honours')) continue;
    for (const h of f.data.honours) {
      const key = JSON.stringify([f.season, f.data.club, h.kind, h.title, h.player, h.match]);
      known.set(key, { f, h });
    }
  }
  return [...known.values()];
}
export function register(frames: Frame[]) {
  const people = new Map<string, { player: Player; frame: Frame; clubs: Set<string> }>();
  for (const frame of frames) {
    if (!frame.editorial.sections.some((k) => k === 'squad' || k === 'profiles')) continue;
    for (const player of frame.data.players) {
      const clubs = people.get(player.id)?.clubs ?? new Set<string>();
      if (player.team === frame.data.team || player.club === frame.data.club) clubs.add(frame.data.club);
      people.set(player.id, { player, frame, clubs });
    }
  }
  return [...people.values()];
}

// Stop at a change of manager, club or team even if the manager later returns.
export function spell(frames: Frame[], seasons = false) {
  const s = frames.at(-1)!.data;
  const last = frames.findLastIndex(
    ({ data: d }) =>
      d.station !== s.station ||
      d.manager !== s.manager ||
      d.club !== s.club ||
      d.team !== s.team ||
      d.world !== s.world ||
      (!seasons && (d.season !== s.season || d.league !== s.league)),
  );
  return frames.slice(last + 1);
}
function rows(s: Snapshot) {
  const data = new Map<string, Stats | undefined>();
  for (const row of s.stats) {
    if (row.kind !== 'league') continue;
    const key = JSON.stringify([row.team, row.player]);
    data.set(key, data.has(key) ? undefined : row);
  }
  return (id: string, team: string) => data.get(JSON.stringify([team, id]));
}
function readMetrics(row?: Stats, baseline?: Stats, interval = false): Score {
  const out: Score = {};
  if (!row || (interval && !baseline)) return out;
  if (!interval && row.rating != null) out.rating = row.rating;
  for (const k of ['appearances', 'goals', 'assists', 'minutes', 'starts'] as const) {
    const v = row[k],
      a = interval ? baseline?.[k] : 0;
    if (v != null && a != null && v >= a) out[k] = v - a;
  }
  if (out.minutes) {
    if (out.goals != null) out.goals90 = (out.goals * 90) / out.minutes;
    if (out.assists != null) out.assists90 = (out.assists * 90) / out.minutes;
    if (out.goals != null && out.assists != null)
      out.contributions90 = ((out.goals + out.assists) * 90) / out.minutes;
  }
  return out;
}
export function performances(current: Frame, baseline?: Frame) {
  const s = current.data;
  const read = rows(s);
  const linked = baseline && baseline.day <= current.day && spell([baseline, current]).length === 2;
  const before = linked ? rows(baseline.data) : undefined;
  const teams = new Set(
    s.tables
      .filter((r) => r.team === s.team && (s.league == null || r.competition === s.league))
      .map((r) => r.competitionId ?? r.competition),
  );
  const members = new Set(
    s.tables.filter((r) => teams.has(r.competitionId ?? r.competition)).map((r) => r.team),
  );
  const previous = new Map(baseline?.data.players.map((p) => [p.id, p.team]));
  const pool = s.players.flatMap((player) => {
    const team = player.team;
    if (!team || (team !== s.team && !members.has(team) && player.club !== s.club)) return [];
    const stats = readMetrics(
      read(player.id, team),
      previous.get(player.id) === team ? before?.(player.id, team) : undefined,
      !!baseline,
    );
    return [{ player, stats }];
  });
  return {
    pool: pool.filter(({ player: p }) => p.team === s.team || members.has(p.team!)),
    squad: pool.filter(({ player: p }) => p.team === s.team),
    club: pool.filter(({ player: p }) => p.team === s.team || p.club === s.club),
  };
}
export const attributes = [
  'pace',
  'finishing',
  'passing',
  'dribbling',
  'tackling',
  'stamina',
  'leadership',
  'strength',
  'heading',
  'reflexes',
] as const;
export type Attribute = (typeof attributes)[number];
export const leagueMetrics = ['minutes', 'appearances', 'goals', 'assists', 'rating'] as const;
export type Growth = Attribute | 'total' | 'marketValue' | (typeof leagueMetrics)[number];
export const leagueMetric = (metric: Growth): metric is (typeof leagueMetrics)[number] =>
  leagueMetrics.some((k) => k === metric);
export function development(frames: Frame[], metric: Growth) {
  const end = frames.at(-1)!;
  const leagueRows = leagueMetric(metric) ? frames.map((f) => rows(f.data)) : [];
  const sameSeason = leagueRows.length > 0 && spell(frames).length === frames.length;
  const series = frames.map((f) => {
    const parent = f.data.clubs.find((c) => c.id === f.data.club)?.name;
    const players = f.editorial.sections.includes('profiles') ? f.data.players : [];
    return new Map(
      players
        .filter((p) => p.team === f.data.team || p.club === f.data.club || (!!parent && p.loan === parent))
        .map((p) => [p.id, p]),
    );
  });
  if (!end.editorial.sections.includes('profiles')) return [];
  return [...series.at(-1)!.values()]
    .map((player) => {
      const known = series.map((s) => s.get(player.id));
      // Totals must have the same denominator at every plotted point.
      const shared = attributes.filter((k) =>
        known.every((p) => !p || !p.attributes || p.attributes[k] != null),
      );
      const values = known.map((p, i) => {
        if (!p) return undefined;
        if (leagueMetric(metric)) {
          if (!sameSeason || !p.team || p.team !== player.team) return undefined;
          return leagueRows[i]!(p.id, p.team)?.[metric];
        }
        if (metric === 'marketValue')
          return frames[i]!.editorial.sections.includes('fees') ? p.value : undefined;
        if (metric !== 'total') return p.attributes?.[metric];
        if (!shared.length || !p.attributes) return undefined;
        return shared.reduce((n, k) => n + p.attributes![k]!, 0);
      });
      const start = values[0],
        finish = values.at(-1);
      const reset =
        leagueMetric(metric) &&
        metric !== 'rating' &&
        values.some((v, i) => v != null && values[i - 1] != null && v < values[i - 1]!);
      const change =
        frames.length > 1 && !reset && start != null && finish != null ? finish - start : undefined;
      return { player, values, start, finish, change, shared, before: known[0] };
    })
    .sort(
      (a, b) =>
        (b.change ?? -Infinity) - (a.change ?? -Infinity) || a.player.name.localeCompare(b.player.name, 'de'),
    );
}
