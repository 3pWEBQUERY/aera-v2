import type { PortraitRule, PortraitStyle, Snapshot } from './fm';

type Line = Snapshot['stats'][number];
export type PortraitResult = {
  background: string;
  origin: 'manual' | 'base' | 'rule';
  rule?: number;
  value?: number;
};

function measure(row: Line, metric: PortraitRule['metric']) {
  if (metric === 'contributions') {
    return row.goals != null && row.assists != null ? row.goals + row.assists : undefined;
  }
  return row[metric];
}

// A season row is cumulative. Never add up snapshots, mix reserve and first teams,
// or infer a missing value from friendlies or a duplicate competition line.
export function resolvePortraits(s: Snapshot, style: PortraitStyle) {
  const result = new Map<string, PortraitResult>();
  if (style.hidden) return result;
  const overrides = new Map(style.overrides.map((o) => [o.player, o.background]));
  const teams = new Map(s.players.map((p) => [p.id, p.team ?? s.team]));
  const lines = new Map<string, Map<string, Line | undefined>>();
  function index(row: Line, key: string) {
    if (row.team !== teams.get(row.player)) return;
    const group = lines.get(row.player) ?? new Map<string, Line | undefined>();
    group.set(key, group.has(key) ? undefined : row);
    lines.set(row.player, group);
  }
  for (const r of s.stats) index(r, r.kind);
  // Only count recorded league seasons before the current season, with the same team ID.
  const start = /^(\d{4})(?:\D|$)/.exec(s.season)?.[1];
  if (start && style.rules.some((r) => r.scope === 'clubLeague')) {
    for (const r of s.history ?? []) {
      if (r.kind === 'league' && r.year < Number(start) && r.year < Number(s.day.slice(0, 4)))
        index(r, String(r.year));
    }
  }
  function read(group: Map<string, Line | undefined>, { scope, metric }: PortraitRule) {
    if (scope === 'clubLeague') {
      let sum: number | undefined;
      for (const [k, row] of group) {
        if (k !== 'league' && !/^\d{4}$/.test(k)) continue;
        if (!row) return;
        const n = measure(row, metric);
        if (n == null) return;
        sum = (sum ?? 0) + n;
      }
      return sum;
    }
    const source = scope === 'season' ? (group.has('overall') ? 'overall' : 'league') : scope;
    const row = group.get(source);
    return row && measure(row, metric);
  }
  for (const { id } of s.players) {
    const manual = overrides.get(id);
    if (manual !== undefined) {
      result.set(id, { background: manual, origin: 'manual' });
      continue;
    }
    const group = lines.get(id);
    let choice: PortraitResult = { background: style.base, origin: 'base' };
    if (group)
      for (const [i, r] of style.rules.entries()) {
        const value = read(group, r);
        if (value != null && value >= r.minimum) {
          choice = { background: r.background, origin: 'rule', rule: i, value };
          break;
        }
      }
    result.set(id, choice);
  }
  return result;
}
