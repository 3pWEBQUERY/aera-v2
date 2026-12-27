import type { Player, Snapshot } from '@aera/core/fm';
import { attributes, sideOf, type Fixture } from './fm-analysis';

type SeasonLine = Snapshot['stats'][number];
export type Figures = Omit<SeasonLine, 'kind'> & { kind: SeasonLine['kind'] | 'reports' };
export const sources = [
  'overall',
  'league',
  'cup',
  'continental',
  'non_competitive',
  'international',
  'reports',
] as const;
export const fields = ['appearances', 'starts', 'minutes', 'goals', 'assists', 'rating'] as const;
export const recorded = (m: Fixture, day: string) =>
  m.day <= day && m.homeGoals != null && m.awayGoals != null;

// Rows are cumulative. An overall line and competition lines must never be added together.
// Use the player's own team, including reserve sides, and reject ambiguous duplicates.
export function scorebook(s: Snapshot) {
  const players = new Map(s.players.map((p) => [p.id, p]));
  const lines = new Map<string, Map<Figures['kind'], Figures | undefined>>();
  for (const r of s.stats) {
    const p = players.get(r.player);
    if (!p || r.team !== (p.team ?? s.team)) continue;
    const byKind = lines.get(r.player) ?? new Map<Figures['kind'], Figures | undefined>();
    byKind.set(r.kind, byKind.has(r.kind) ? undefined : r);
    lines.set(r.player, byKind);
  }
  // Match reports are an explicitly separate sample. Never complete a league line
  // with numbers from friendlies or with a second snapshot of the same game.
  for (const m of s.matches) {
    if (!recorded(m, s.day)) continue;
    const starts = new Set(m.events.filter((e) => e.type === 'start').map((e) => e.player));
    const played = new Set([...starts, ...m.events.filter((e) => e.type === 'in').map((e) => e.player)]);
    const details = new Map(m.performances.map((r) => [r.player, r]));
    for (const id of new Set([...played, ...details.keys()])) {
      const p = players.get(id);
      if (!p) continue;
      const team = p.team ?? s.team;
      if (team !== m.homeId && team !== m.awayId && !(team === s.team && sideOf(m, s) != null)) continue;
      const perf = details.get(id);
      if (!played.has(id) && !(perf?.minutes || perf?.appearances || perf?.starts)) continue;
      const byKind = lines.get(id) ?? new Map<Figures['kind'], Figures | undefined>();
      const old = byKind.get('reports');
      const line: Figures = { kind: 'reports', team, player: id, appearances: (old?.appearances ?? 0) + 1 };
      for (const key of ['minutes', 'goals', 'assists', 'starts'] as const) {
        const n = key === 'starts' && played.has(id) ? Number(starts.has(id)) : perf?.[key];
        if (n != null && (!old || old[key] != null)) line[key] = (old?.[key] ?? 0) + n;
      }
      if (!old && perf?.rating != null) line.rating = perf.rating;
      byKind.set('reports', line);
      lines.set(id, byKind);
    }
  }
  const available = sources.filter((kind) => [...lines.values()].some((byKind) => byKind.get(kind)));
  function all(id: string) {
    const rows = lines.get(id);
    return sources.flatMap((kind) => rows?.get(kind) ?? []);
  }
  function read(id: string, kind = '') {
    const rows = all(id);
    if (kind) return rows.find((r) => r.kind === kind);
    const official = rows.filter((r) => r.kind !== 'reports');
    return official.find((r) => r.appearances || r.starts || r.minutes) ?? official[0] ?? rows[0];
  }
  return { read, all, available };
}
export type Scorebook = ReturnType<typeof scorebook>;
export const strongest = (p: Player) =>
  attributes.filter((k) => p.attributes?.[k] != null).sort((a, b) => p.attributes![b]! - p.attributes![a]!);
export function clubTeams(s: Snapshot) {
  const groups = new Map<string, string | undefined>([[s.team, undefined]]);
  const club = s.clubs.find((c) => c.id === s.club)?.name;
  const teams = new Set<string>([s.team]);
  if (club)
    for (const m of s.matches) {
      if (m.homeId && m.home === club) teams.add(m.homeId);
      if (m.awayId && m.away === club) teams.add(m.awayId);
    }
  for (const p of s.players) {
    if (p.team && p.group && teams.has(p.team) && !groups.get(p.team)) groups.set(p.team, p.group);
  }
  return groups;
}
export function teamOf(m: Fixture, s: Snapshot, groups: ReturnType<typeof clubTeams>) {
  const side = sideOf(m, s);
  if (side != null) return { id: s.team, side };
  const home = m.homeId != null && groups.has(m.homeId),
    away = m.awayId != null && groups.has(m.awayId);
  if (home === away) return;
  return { id: (home ? m.homeId : m.awayId)!, side: home ? 0 : 1 };
}
