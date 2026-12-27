import { useState } from 'react';
import type { Frame, Player, Snapshot } from '@aera/core/fm';
import { type Route, type Fixture, sideOf } from '@/lib/fm-analysis';
import { attributes, type Attribute } from '@/lib/fm-analysis';
import { type Scorebook } from '@/lib/fm-scorebook';
import { attrName, band } from './player-print';
import { useMessages } from '../i18n';
import { Face, MatchPhoto } from './photography';
import { useReadingFilter } from './reading';

import { positionUnit as unit, positionUnits as roles } from '@aera/core/fm';
type Props = { frame: Frame; route: Route };
export function SquadPlan({
  frame: f,
  players,
  route,
  stats,
  source,
}: { players: Player[]; stats: Scorebook; source: string } & Props) {
  const { fm: t } = useMessages();
  const [formation, shape] = useState('4-3-3');
  const [faces, photos] = useState(true);
  const score = (p: Player) => stats.read(p.id, source);
  const sorted = players
    .filter((p) => p.team === f.data.team || p.club === f.data.club || (!p.team && !p.club))
    .sort(
      (a, b) =>
        (score(b)?.rating ?? -1) - (score(a)?.rating ?? -1) ||
        (score(b)?.minutes ?? -1) - (score(a)?.minutes ?? -1),
    );
  const groups = roles.map((role) => sorted.filter((p) => unit(p) === role));
  const split = formation.split('-').map(Number);
  const sizes = [1, split[0]!, split.slice(1, -1).reduce((n, k) => n + k, 0), split.at(-1)!];
  const link = (p: Player) =>
    route(f.editorial.sections.includes('profiles') ? 'profiles' : 'squad', p.id, f);
  const rated = groups.map((g) => g.filter((p) => (score(p)?.rating ?? 0) > 0));
  // Prefer a genuine wide forward before leaving a front-line slot vacant.
  // A player assigned here cannot also start in midfield.
  const wide = rated[2]!
    .filter((p) => /^AM[RL]|^OM[RL]/i.test(p.position ?? ''))
    .slice(0, Math.max(0, sizes[3]! - rated[3]!.length));
  rated[2] = rated[2]!.filter((p) => !wide.includes(p));
  rated[3]!.push(...wide);
  const slots = split.slice(1, -1);
  let offset = 0;
  const rows = [
    rated[0]!.slice(0, 1),
    rated[1]!.slice(0, sizes[1]),
    ...slots.map((size) => {
      const i = offset;
      offset += size;
      return rated[2]!.slice(i, i + size);
    }),
    rated[3]!.slice(0, sizes[3]),
  ];
  return (
    <section className="fm-stack">
      <div className="fm-line">
        <h3>
          {source === 'league' || (!source && stats.available.length === 1 && stats.available[0] === 'league')
            ? t.ratedXI
            : t.depthChart}
        </h3>
        <div className="fm-row">
          <select value={formation} aria-label={t.tactic} onChange={(e) => shape(e.target.value)}>
            {['4-3-3', '4-4-2', '3-5-2', '4-2-3-1'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button type="button" className="btn small" aria-pressed={faces} onClick={() => photos(!faces)}>
            {faces ? t.portraits : t.shirtFM}
          </button>
        </div>
      </div>
      <div className="fm-plan">
        <div className="fm-pitch">
          {[1, ...split]
            .map((n, i) => (
              <div key={i}>
                {Array.from({ length: n }, (_, j) => {
                  const p = rows[i]![j];
                  return p ? (
                    <a key={p.id} href={link(p)}>
                      {faces ? <Face player={p} frame={f} /> : <i>{p.position}</i>}
                      <span>{p.name}</span>
                      <b>{score(p)?.rating}</b>
                    </a>
                  ) : (
                    <span className="fm-vacant" key={j}>
                      –
                    </span>
                  );
                })}
              </div>
            ))
            .reverse()}
        </div>
        <div className="fm-stack">
          {groups.map((g, i) => (
            <div className="fm-depth" key={i}>
              <h3>
                {roles[i]} · {g.length} / {sizes[i]}
              </h3>
              {g.map((p, j) => (
                <a className="fm-line" key={p.id} href={link(p)}>
                  <span>
                    {j + 1} · {p.name} · {p.position}
                  </span>
                  <strong>{score(p)?.rating ?? '–'}</strong>
                </a>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export function SquadFacts({ frame: f, players }: { frame: Frame; players: Player[] }) {
  const { fm: t } = useMessages();
  const born = players.flatMap((p) =>
    p.born
      ? [Number(f.day.slice(0, 4)) - Number(p.born.slice(0, 4)) - Number(f.day.slice(5) < p.born.slice(5))]
      : [],
  );
  const nations = new Set(players.flatMap((p) => (p.nation ? [p.nation] : [])));
  const value =
    players.every((p) => p.value != null) && players.length
      ? players.reduce((s, p) => s + p.value!, 0)
      : undefined;
  if (!players.length) return null;
  return (
    <dl className="fm-facts fm-squad-facts">
      <div>
        <dt>{t.player}</dt>
        <dd>{players.length}</dd>
      </div>
      {!!born.length && (
        <div>
          <dt>
            {t.ageFM} · {born.length}/{players.length}
          </dt>
          <dd>
            {(born.reduce((s, n) => s + n, 0) / born.length).toLocaleString(t.intl, {
              maximumFractionDigits: 1,
            })}
          </dd>
        </div>
      )}
      {!!nations.size && (
        <div>
          <dt>{t.nationals}</dt>
          <dd>{nations.size}</dd>
        </div>
      )}
      {value != null && (
        <div>
          <dt>{t.marketValue}</dt>
          <dd>{value.toLocaleString(t.intl)}</dd>
        </div>
      )}
    </dl>
  );
}
export function SquadStatus({ frame: f, route }: Props) {
  const { fm: t } = useMessages();
  const current = f.data.players.filter(
    (p) => p.status && (p.team === f.data.team || p.club === f.data.club),
  );
  if (!current.length) return null;
  return (
    <details className="fm-inset">
      <summary>
        {t.availability} · {current.length}
      </summary>
      {current.map((p) => (
        <a
          className="fm-line"
          href={route(f.editorial.sections.includes('profiles') ? 'profiles' : 'squad', p.id, f)}
          key={p.id}
        >
          <Face player={p} frame={f} />
          <strong>{p.name}</strong>
          <span>{p.status}</span>
        </a>
      ))}
    </details>
  );
}
export function MatchHistory({ games, s, route }: { games: Fixture[]; s: Snapshot; route: Route }) {
  const { fm: t } = useMessages();
  const buckets = new Map<string, Fixture[]>();
  for (const m of games) {
    if (sideOf(m, s) == null || m.day > s.day || m.homeGoals == null || m.awayGoals == null) continue;
    const key = m.day.slice(0, 7);
    const list = buckets.get(key) ?? [];
    list.push(m);
    buckets.set(key, list);
  }
  if (!buckets.size) return null;
  return (
    <section className="fm-stack">
      <h3>{t.chronological}</h3>
      <div className="fm-months">
        {[...buckets]
          .sort(([a], [b]) => b.localeCompare(a))
          .map(([month, rows]) => {
            const margin = (m: Fixture) => (m.homeGoals! - m.awayGoals!) * (sideOf(m, s) === 0 ? 1 : -1);
            const deltas = rows.map(margin),
              goals = deltas.reduce((n, g) => n + g, 0);
            return (
              <details key={month}>
                <summary>
                  <strong>
                    {new Date(month + '-01T00:00:00Z').toLocaleDateString(t.intl, {
                      month: 'long',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </strong>{' '}
                  · {deltas.filter((d) => d > 0).length} / {deltas.filter((d) => d === 0).length} /{' '}
                  {deltas.filter((d) => d < 0).length} · Δ {goals > 0 ? '+' : ''}
                  {goals}
                </summary>
                {rows.map((m) => (
                  <a className="fm-line" key={m.id} href={route('matches', m.id)}>
                    {m.day} · {m.home} {m.homeGoals} : {m.awayGoals} {m.away}
                  </a>
                ))}
              </details>
            );
          })}
      </div>
    </section>
  );
}
export function GameLinks({ games, match, frame: f, route }: Props & { games: Fixture[]; match: Fixture }) {
  const { fm: t } = useMessages();
  const at = games.findIndex((m) => m.id === match.id);
  const prev = games[at - 1],
    next = games[at + 1];
  const other = (m: Fixture) => (sideOf(m, f.data) === 1 ? (m.homeId ?? m.home) : (m.awayId ?? m.away));
  const matches = games.filter((m) => m.id !== match.id && other(m) === other(match));
  return (
    <>
      <div className="fm-line">
        {prev && (
          <a href={route('matches', prev.id)}>
            ← {t.lastMatch} · {prev.day}
          </a>
        )}
        {next && (
          <a href={route('matches', next.id)}>
            {t.nextMatch} · {next.day} →
          </a>
        )}
      </div>
      <MatchPhoto f={f} match={match} link={route('club', '', f)} />
      {match.stadium && f.editorial.sections.includes('journey') && (
        <a href={route('atlas') + '&findMatch=' + encodeURIComponent(match.stadium)}>
          {match.stadium} · {t.atlas} →
        </a>
      )}
      {matches.length > 0 && (
        <details className="fm-inset">
          <summary>
            {t.vsTeam} · {matches.length}
          </summary>
          {matches.map((m) => (
            <a key={m.id} className="fm-line" href={route('matches', m.id)}>
              {m.day} · {m.home} {m.homeGoals ?? '–'} : {m.awayGoals ?? '–'} {m.away}
            </a>
          ))}
        </details>
      )}
    </>
  );
}
export function PlayerControls({ frame: f, p, route }: Props & { p: Player }) {
  const { fm: t } = useMessages();
  const family = f.data.players.filter((row) => row.team === p.team);
  const i = family.findIndex((row) => row.id === p.id);
  const prev = family[i - 1],
    next = family[i + 1];
  const unitLink = (p: Player) =>
    route(f.editorial.sections.includes('profiles') ? 'profiles' : 'squad', p.id, f);
  return (
    <nav className="fm-strip" aria-label={t.profiles}>
      {prev && (
        <a href={unitLink(prev)}>
          ← {t.lastPlayer} · {prev.name}
        </a>
      )}
      {f.editorial.sections.includes('squad') && <a href={route('squad', '', f)}>{t.squad}</a>}
      {next && (
        <a href={unitLink(next)}>
          {t.nextPlayer} · {next.name} →
        </a>
      )}
    </nav>
  );
}
const priorities = {
  GK: ['reflexes', 'leadership', 'passing'],
  D: ['heading', 'tackling', 'strength', 'pace'],
  M: ['passing', 'dribbling', 'stamina', 'leadership'],
  F: ['finishing', 'pace', 'heading', 'dribbling'],
};
function SkillChart({ p, prior, keys }: { p: Player; prior?: Player; keys: Attribute[] }) {
  const { fm: t } = useMessages();
  function point(i: number, r: number) {
    const a = (Math.PI * 2 * i) / keys.length;
    return [200 + Math.sin(a) * r, 152 - Math.cos(a) * r] as const;
  }
  const draw = (get: (k: Attribute) => number) =>
    keys.map((k, i) => point(i, get(k) * 5.3).join(',')).join(' ');
  return (
    <svg className="fm-skill-chart" viewBox="0 0 400 304" aria-hidden="true">
      {[20, 15, 10, 5].map((n) => (
        <polygon
          key={n}
          points={draw(() => n)}
          stroke="var(--line)"
          fill="var(--fm-ribbon)"
          fillOpacity=".035"
        />
      ))}
      {keys.map((k, i) => {
        const [x, y] = point(i, 106),
          [tx, ty] = point(i, 118);
        return (
          <g key={k}>
            <line x1="200" y1="152" x2={x} y2={y} stroke="var(--line)" />
            <text
              x={tx}
              y={ty + (ty < 48 ? -4 : ty > 255 ? 9 : 4)}
              textAnchor={tx > 216 ? 'start' : tx < 184 ? 'end' : 'middle'}
              fontWeight="650"
              fontSize="12"
              fill="currentColor"
            >
              {attrName(k, t)}
            </text>
          </g>
        );
      })}
      {prior && keys.every((k) => prior.attributes?.[k] != null) && (
        <polygon
          points={draw((k) => prior.attributes![k]!)}
          fill="none"
          stroke="currentColor"
          strokeDasharray="4 3"
          strokeWidth="1.7"
        />
      )}
      <polygon
        points={draw((k) => p.attributes![k]!)}
        fill="currentColor"
        fillOpacity=".16"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {keys.map((k, i) => {
        const [cx, cy] = point(i, p.attributes![k]! * 5.3);
        return (
          <circle
            key={k}
            cx={cx}
            cy={cy}
            r="4.5"
            stroke="var(--surface)"
            strokeWidth="1.5"
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
}
export function Skills({ p, prior }: { p: Player; prior?: Player }) {
  const { fm: t } = useMessages();
  const [role, choose] = useReadingFilter('playerRole');
  const selected = roles.find((r) => r === role);
  const available = attributes.filter((k) => p.attributes?.[k] != null);
  if (!available.length) return null;
  const rows = available.filter((k) => !selected || priorities[selected].includes(k));
  return (
    <section className="fm-card fm-stack fm-skill-panel">
      <div className="fm-line">
        <div>
          <small className="fm-kicker">{t.ratingScaleFM}</small>
          <h2>{t.attributes}</h2>
        </div>
        <select value={role} aria-label={t.roleBased} onChange={(e) => choose(e.target.value)}>
          <option value="">{t.all}</option>
          {roles
            .filter((k) => available.some((attr) => priorities[k].includes(attr)))
            .map((k) => (
              <option key={k} value={k}>
                {t.roleBased} · {k}
              </option>
            ))}
        </select>
      </div>
      <div className="fm-skill-view">
        {rows.length >= 3 && (
          <figure>
            <SkillChart p={p} prior={prior} keys={rows} />
            {prior && rows.every((k) => prior.attributes?.[k] != null) && (
              <figcaption>┄ {t.sinceSave} · Δ</figcaption>
            )}
          </figure>
        )}
        <div>
          {rows.map((key) => {
            const n = p.attributes![key]!,
              old = prior?.attributes?.[key],
              change = old != null ? n - old : 0;
            return (
              <div key={key} className="fm-skill-bar">
                <span>{attrName(key, t)}</span>
                <span aria-hidden="true" className="fm-ink-track">
                  <i style={{ width: n * 5 + '%' }} />
                </span>
                <b data-band={band(n)}>{n}</b>
                <strong data-trend={Math.sign(change)}>
                  {change ? (change > 0 ? '+' : '') + change : ''}
                </strong>
              </div>
            );
          })}
          {!rows.length && <p>{t.missing}</p>}
        </div>
      </div>
    </section>
  );
}
