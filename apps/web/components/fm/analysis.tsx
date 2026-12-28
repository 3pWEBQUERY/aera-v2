import { useMemo, useState } from 'react';
import { viewEnabled, positionUnit, type Frame, type Player } from '@aera/core/fm';
import {
  attributes,
  development,
  foldName,
  metricNames,
  leagueMetric,
  leagueMetrics,
  performances,
  results,
  spell,
  type Growth,
  type Measure,
  type Route,
} from '@/lib/fm-analysis';
import { useMessages } from '../i18n';
import { scorebook, strongest } from '@/lib/fm-scorebook';
import { Portrait, PlayerLine, sourceName, attrName, teamName } from './player-print';
import { Icon } from '../icons';
import { clubName } from './common';
import { usePlayerMarks } from './navigation';
import { useReadingFilter } from './reading';

type Props = { frames: Frame[]; route: Route };
type Current = { frame: Frame; route: Route };
type Words = ReturnType<typeof useMessages>['fm'];
const num = (n: number | undefined, t: Words) =>
  n?.toLocaleString(t.intl, { maximumFractionDigits: 2 }) ?? '–';
const delta = (n: number | undefined, t: Words) => (n != null && n > 0 ? '+' : '') + num(n, t);
const metricLabel = (m: Measure, t: Words) =>
  m === 'goals90'
    ? t.goals + ' / 90′'
    : m === 'assists90'
      ? t.assists + ' / 90′'
      : m === 'starts'
        ? t.labelStartingEleven
        : t[m];
const growthLabel = (g: Growth, t: Words) =>
  leagueMetric(g)
    ? t.importLeague + ' · ' + t[g]
    : g === 'total'
      ? t.sharedTotal
      : g === 'heading'
        ? t.headingFM
        : t[g];

function Person({ player, frame, route }: Current & { player: Player }) {
  return frame.editorial.sections.includes('profiles') ? (
    <a href={route('profiles', player.id, frame)}>{player.name}</a>
  ) : (
    <span>{player.name}</span>
  );
}
type Performers = ReturnType<typeof performances>['squad'];
const leaderMetrics = ['goals', 'assists', 'minutes', 'rating'] as const;
function MetricMark({ metric }: { metric: (typeof leaderMetrics)[number] }) {
  if (metric === 'minutes') return <Icon name="clock" size={18} />;
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {metric === 'goals' ? (
        <>
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 8l4 3-1.5 4.5h-5L8 11zm0 0V4m4 7 4-1.5m-5.5 6 2.5 3m-7.5-3-2.5 3m1-7.5L4 9.5" />
        </>
      ) : metric === 'assists' ? (
        <>
          <circle cx="5" cy="18" r="2.5" />
          <path d="M9 17c7-1 9-5 9-13m-5 5 5-5 4 5M3 12l2-2m3-3 2-2" />
        </>
      ) : (
        <path d="m12 2 3 6.4 7 1-5 4.9 1.2 7L12 18l-6.2 3.3 1.2-7-5-4.9 7-1Z" />
      )}
    </svg>
  );
}

function Best({ list, frame, route, heading }: Current & { list: Performers; heading?: string }) {
  const { fm: t } = useMessages();
  const profiles = frame.editorial.sections.includes('profiles');
  const Profile = profiles ? 'a' : 'div';
  const href = (p: Player) => (profiles ? route('profiles', p.id, frame) : undefined);
  const leaders = leaderMetrics.flatMap((metric) => {
    const best = list.reduce((max, row) => Math.max(max, row.stats[metric] ?? 0), 0);
    if (!best) return [];
    const [first, ...tied] = list.filter((row) => row.stats[metric] === best);
    if (!first) return [];
    const { player, stats } = first;
    const value = num(best, t);
    const appearances = stats.appearances;
    const meta = [
      player.position,
      appearances != null &&
        num(appearances, t) + ' ' + (appearances === 1 ? t.labelLeagueAppearance : t.appearances),
    ]
      .filter(Boolean)
      .join(' · ');
    return [
      <article key={metric} className="fm-leader" aria-label={t[metric]} data-unit={positionUnit(player)}>
        <Profile className="fm-leader-main" href={href(player)}>
          <div className="fm-leader-art">
            <div className="fm-leader-figure">
              <span>
                <MetricMark metric={metric} />
                {t[metric]}
              </span>
              <strong style={{ fontSize: `min(23cqi, ${72 / value.length}cqi, 4.5rem)` }}>{value}</strong>
            </div>
            <Portrait p={player} f={frame} />
          </div>
          <div className="fm-leader-name">
            <span>{player.name}</span>
            {profiles && <Icon name="right" size={17} />}
          </div>
        </Profile>
        {tied.length ? (
          <details className="fm-leader-ties">
            <summary>
              <span>
                +{tied.length} · {t.sharedLead}
              </span>
              <Icon name="down" size={16} />
            </summary>
            {tied.map(({ player: other }) => (
              <Profile
                className="fm-leader-peer"
                key={other.id}
                data-unit={positionUnit(other)}
                href={href(other)}
              >
                <Portrait p={other} f={frame} />
                <span>{other.name}</span>
              </Profile>
            ))}
          </details>
        ) : (
          meta && <small className="fm-leader-meta">{meta}</small>
        )}
      </article>,
    ];
  });
  if (!leaders.length) return null;
  return (
    <div className="fm-standouts">
      {heading && <h3>{heading}</h3>}
      <div className="fm-leaders" data-count={leaders.length}>
        {leaders}
      </div>
    </div>
  );
}
export function Leaders({ frame, route }: Current) {
  const { fm: t } = useMessages();
  return <Best list={performances(frame).squad} frame={frame} route={route} heading={t.seasonLeaders} />;
}

function Team({
  players,
  group,
  set,
  loans,
}: {
  players: Player[];
  group: string;
  set: (v: string) => void;
  loans?: boolean;
}) {
  const { fm: t } = useMessages();
  const labels = [...new Set(players.flatMap((p) => (p.group ? [p.group] : [])))];
  return (
    <label>
      {t.team}
      <select value={group} onChange={(e) => set(e.target.value)}>
        <option value="">{t.all}</option>
        {loans && players.some((p) => p.loan) && <option value="loan">{t.labelLoans}</option>}
        {labels.map((g) => (
          <option key={g} value={g}>
            {teamName(g, t)}
          </option>
        ))}
      </select>
    </label>
  );
}
function GoalChart({ games, route }: { games: ReturnType<typeof results>; route: Route }) {
  const { fm: t } = useMessages();
  if (!games.length) return null;
  const scale = games.reduce((n, { m }) => Math.max(n, ...(m.xg ?? []), m.homeGoals!, m.awayGoals!), 1);
  const xg = games.filter((g) => g.m.xg);
  return (
    <section className="fm-card fm-stack">
      <h2>{xg.length ? t.goalQuality : t.goals}</h2>
      {xg.length > 0 && (
        <div className="fm-row">
          <span className="fm-key">{t.goals}</span>
          <span className="fm-key fm-expected">xG</span>
          <small>
            {xg.length} {t.labelOf} {games.length} · xG{' '}
            {num(
              xg.reduce((n, g) => n + g.m.xg![g.side]!, 0),
              t,
            )}{' '}
            :{' '}
            {num(
              xg.reduce((n, g) => n + g.m.xg![1 - g.side]!, 0),
              t,
            )}
          </small>
        </div>
      )}
      <div className="fm-score-list">
        {games.map(({ f, m, side, scored, conceded }) => (
          <a key={m.id} className="fm-score" href={route('matches', m.id, f)}>
            <span>
              <small>
                {m.day} · {side ? t.onRoad : t.atHome}
              </small>
              <br />
              {side ? m.home : m.away}
            </span>
            <strong>
              {scored} : {conceded}
            </strong>
            <span className="fm-xg-strip" aria-hidden="true">
              <span style={{ width: (100 * scored) / scale + '%' }} />
              {m.xg && <span style={{ width: (100 * m.xg[side]!) / scale + '%' }} />}
            </span>
            <span>{m.xg ? 'xG ' + num(m.xg[side], t) + ' : ' + num(m.xg[1 - side], t) : '–'} ↗</span>
          </a>
        ))}
      </div>
    </section>
  );
}
function Scatter({
  list,
  pool,
  x,
  y,
  frame,
  route,
}: Current & { list: Performers; pool: Performers; x: Measure; y: Measure }) {
  const { fm: t } = useMessages();
  const [selected, select] = useState('');
  const points = list
    .flatMap((r) => {
      const a = r.stats[x],
        b = r.stats[y];
      return a != null && b != null ? [{ player: r.player, a, b }] : [];
    })
    .sort((a, b) => b.b - a.b || b.a - a.a);
  if (!points.length)
    return (
      <p>
        {t.missing} · {t.excludedFM} {list.length}
      </p>
    );
  const active = points.find((p) => p.player.id === selected) ?? points[0]!;
  const rankPool = pool.flatMap((p) => (p.stats[y] != null ? [p.stats[y]] : [])).sort((a, b) => b - a);
  const ranks = new Map<number, number>();
  rankPool.forEach((score, index) => {
    if (!ranks.has(score)) ranks.set(score, index + 1);
  });
  const label =
    pool !== list && pool.some((p) => p.player.team !== frame.data.team && p.stats[y] != null)
      ? t.comparisonPool
      : t.squadRank;
  const domain = (axis: 'a' | 'b') => {
    const values = points.map((p) => p[axis]);
    const min = Math.floor(Math.min(...values)),
      max = Math.max(min + 1, Math.ceil(Math.max(...values)));
    return { min, max, ratio: (n: number) => 0.05 + (0.9 * (n - min)) / (max - min) };
  };
  const h = domain('a'),
    v = domain('b');
  return (
    <>
      <div className="fm-plot-grid">
        <div>
          <small>
            ↑ {metricLabel(y, t)} · {num(v.min, t)} – {num(v.max, t)}
          </small>
          <button
            type="button"
            className="fm-plot"
            aria-label={
              t.labelPlayerComparison +
              ' · ' +
              active.player.name +
              ' · ' +
              metricLabel(x, t) +
              ' ' +
              num(active.a, t) +
              ' · ' +
              metricLabel(y, t) +
              ' ' +
              num(active.b, t)
            }
            onClick={(e) => {
              if (!e.detail) {
                select(points[(points.indexOf(active) + 1) % points.length]!.player.id);
                return;
              }
              // Treat the whole chart as one target. A second tap on a shared
              // coordinate cycles through the players with coincident points.
              const box = e.currentTarget.getBoundingClientRect();
              const distances = points.map((p) =>
                Math.hypot(
                  e.clientX - box.left - h.ratio(p.a) * box.width,
                  box.bottom - e.clientY - v.ratio(p.b) * box.height,
                ),
              );
              const nearest = Math.min(...distances);
              const tied = points.filter((_, i) => distances[i] === nearest);
              select(tied[(tied.indexOf(active) + 1) % tied.length]!.player.id);
            }}
          >
            {points.map(({ player, a, b }) => (
              <span
                aria-hidden="true"
                key={player.id}
                data-active={active.player.id === player.id}
                title={player.name + ' · ' + num(a, t) + ' / ' + num(b, t)}
                style={{ left: h.ratio(a) * 100 + '%', bottom: v.ratio(b) * 100 + '%' }}
              />
            ))}
          </button>
          <small>
            {num(h.min, t)} – {num(h.max, t)} · {metricLabel(x, t)} →
          </small>
        </div>
        <div className="fm-inset fm-stack">
          <select aria-label={t.player} value={active.player.id} onChange={(e) => select(e.target.value)}>
            {points.map(({ player }) => (
              <option key={player.id} value={player.id}>
                {player.name} · #{player.id}
              </option>
            ))}
          </select>
          <div aria-live="polite">
            <h3>
              <Person player={active.player} frame={frame} route={route} />
            </h3>
            <small>
              {active.player.position} · #{active.player.id}
            </small>
            <dl className="fm-facts">
              <div>
                <dt>{metricLabel(x, t)}</dt>
                <dd>{num(active.a, t)}</dd>
              </div>
              <div>
                <dt>{metricLabel(y, t)}</dt>
                <dd>{num(active.b, t)}</dd>
              </div>
              <div>
                <dt>
                  {label} · {metricLabel(y, t)}
                </dt>
                <dd>
                  #{ranks.get(active.b)} / {rankPool.length}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
      <small role="status">
        {points.length} {t.labelOf} {list.length} · {t.excludedFM} {list.length - points.length}
      </small>
      <details>
        <summary>
          {t.labelTable.replace(' →', '')} · {label}
        </summary>
        <div className="fm-table" tabIndex={0} role="region" aria-label={t.labelPlayerComparison}>
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{t.player}</th>
                <th scope="col">{metricLabel(x, t)}</th>
                <th scope="col">{metricLabel(y, t)}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.player.id}>
                  <td>{ranks.get(p.b)}</td>
                  <td>
                    <Person player={p.player} frame={frame} route={route} />
                  </td>
                  <td>{num(p.a, t)}</td>
                  <td>{num(p.b, t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function DataCenter({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const [period, setPeriod] = useReadingFilter('analysisPeriod'),
    [group, setGroup] = useReadingFilter('teamFilter');
  const [horizontal, setX] = useReadingFilter('xMetric'),
    [vertical, setY] = useReadingFilter('yMetric');
  const [minimum, setMin] = useReadingFilter('minutesMin');
  const frame = frames.at(-1)!;
  const season = spell(frames).filter((f) => viewEnabled(f.editorial, 'datacenter'));
  const lastEpisode = season.findLast((f) => f.episode !== frame.episode);
  const baseline = period === 'episode' ? lastEpisode : period === 'last' ? season.at(-2) : undefined;
  const interval = !!baseline;
  const { pool, club } = useMemo(() => performances(frame, baseline), [frame, baseline]);
  const threshold = Number(minimum) || 0;
  const enough = (r: Performers[number]) => !threshold || (r.stats.minutes ?? -1) >= threshold;
  const list = club.filter((r) => enough(r) && (!group || r.player.group === group));
  const otherTeam = list.some((r) => r.player.team !== frame.data.team);
  const qualifying = otherTeam ? list : pool.filter(enough);
  const metrics = metricNames.filter((k) => !interval || k !== 'rating');
  const x = metrics.find((k) => k === horizontal) ?? 'minutes';
  const y =
    metrics.find((k) => k === vertical && k !== x) ??
    (x !== 'rating' && !interval ? 'rating' : x !== 'goals' ? 'goals' : 'assists');
  const games = results(season).filter((g) => !baseline || g.m.day > baseline.day);
  return (
    <>
      <section className="fm-card fm-stack">
        <div>
          <small>
            {clubName(frame.data)} · {frame.season} · {frame.data.league}
          </small>
          <h2>{t.datacenter}</h2>
        </div>
        <div className="fm-controls">
          <Team players={club.map((r) => r.player)} group={group} set={setGroup} />
          <label>
            {t.periodFM}
            <select value={interval ? period : ''} onChange={(e) => setPeriod(e.target.value)}>
              <option value="">{t.season}</option>
              {lastEpisode && <option value="episode">{t.sinceIssue}</option>}
              {season.length > 1 && <option value="last">{t.sinceSave}</option>}
            </select>
          </label>
          <label>
            {t.minMinutes}
            <input
              type="number"
              min="0"
              max="99999"
              value={minimum}
              placeholder="0"
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
        </div>
        <small>
          {baseline && baseline.day + ' – '}
          {frame.day} · {list.length} {t.labelOf} {club.length} {t.player}
        </small>
        <Best list={list} frame={frame} route={route} />
      </section>
      <section className="fm-card fm-stack">
        <h2>{t.labelPlayerComparison}</h2>
        <div className="fm-controls">
          <label>
            {t.xAxis}
            <select
              value={x}
              onChange={(e) => {
                if (e.target.value === y) setY(x);
                setX(e.target.value);
              }}
            >
              {metrics.map((k) => (
                <option key={k} value={k}>
                  {metricLabel(k, t)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.yAxis}
            <select
              value={y}
              onChange={(e) => {
                if (e.target.value === x) setX(y);
                setY(e.target.value);
              }}
            >
              {metrics.map((k) => (
                <option key={k} value={k}>
                  {metricLabel(k, t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Scatter {...{ list, pool: qualifying, x, y, frame, route }} />
      </section>
      {frame.editorial.sections.includes('matches') && <GoalChart games={games} route={route} />}
    </>
  );
}

type ProgressRow = ReturnType<typeof development>[number];
function Race({
  frames,
  rows,
  metric,
  route,
}: {
  frames: Frame[];
  rows: ProgressRow[];
  metric: Growth;
  route: Route;
}) {
  const { fm: t } = useMessages();
  const [focus, highlight] = useState('');
  const [index, choose] = useState<number>();
  const slot = index != null && frames[index] ? index : frames.length - 1;
  const at = frames[slot]!;
  const active = rows.find((r) => r.player.id === focus) ?? rows[0];
  if (!active || frames.length < 2) return null;
  const data = rows.map((row) =>
    row.values.map((n) => (n != null && row.start != null ? n - row.start : undefined)),
  );
  const limits: [number, number] = [0, 0];
  for (const series of data)
    for (const value of series) {
      if (value == null) continue;
      limits[0] = Math.min(limits[0], value);
      limits[1] = Math.max(limits[1], value);
    }
  const min = limits[0] || -1,
    max = limits[1] || 1;
  const x = (i: number) => 16 + (i * 608) / (frames.length - 1),
    y = (n: number) => 16 + (196 * (max - n)) / (max - min);
  return (
    <div className="fm-stack">
      <h3>
        {t.trendLabel} · Δ {growthLabel(metric, t)}
      </h3>
      <div className="fm-race">
        <svg
          className="fm-plot"
          viewBox="0 0 640 228"
          role="img"
          aria-label={
            t.trendLabel + ' · ' + rows.map((r) => r.player.name + ' ' + delta(r.change, t)).join(', ')
          }
        >
          <line x1="0" x2="640" y1={y(0)} y2={y(0)} stroke="var(--secondary)" strokeDasharray="5 4" />
          <line x1={x(slot)} x2={x(slot)} y1="0" y2="228" stroke="var(--secondary)" strokeDasharray="3 4" />
          {rows
            .map((r, i) => ({ r, i }))
            .sort((a, b) => Number(a.r === active) - Number(b.r === active))
            .map(({ r, i }) => {
              const a = data[i]!;
              const path = a
                .map((n, k) => (n == null ? '' : (a[k - 1] == null ? 'M' : 'L') + x(k) + ',' + y(n)))
                .join(' ');
              return (
                <g key={r.player.id} data-line={i} opacity={r === active ? 1 : 0.52}>
                  <path
                    d={path}
                    stroke="currentColor"
                    strokeWidth={r === active ? 4 : 2}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {a.map(
                    (n, k) =>
                      n != null &&
                      (k === slot || k === 0 || k === a.length - 1 || a.length < 36) && (
                        <circle
                          key={k}
                          cx={x(k)}
                          cy={y(n)}
                          r={k === slot ? 6 : 3}
                          stroke="var(--surface)"
                          fill="currentColor"
                        >
                          <title>{r.player.name + ' · ' + frames[k]!.day + ' · ' + delta(n, t)}</title>
                        </circle>
                      ),
                  )}
                </g>
              );
            })}
        </svg>
        <div className="fm-record-labels">
          <small>{frames[0]!.day}</small>
          <small>
            {delta(min, t)} … {delta(max, t)}
          </small>
          <small>{frames.at(-1)!.day}</small>
        </div>
        <label>
          {t.episode} {at.episode} · {at.day}
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            value={slot}
            aria-valuetext={at.day}
            onChange={(e) => choose(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="fm-row">
        {rows.map((r, i) => (
          <button
            key={r.player.id}
            className="btn small"
            type="button"
            data-line={i}
            aria-pressed={r === active}
            onClick={() => highlight(r.player.id)}
          >
            <Portrait p={r.player} f={frames.at(-1)!} /> <span aria-hidden="true">●</span> {r.player.name} ·{' '}
            {delta(data[i]![slot], t)}
          </button>
        ))}
      </div>
      <div className="fm-inset" aria-live="polite">
        <div className="fm-row">
          <Portrait p={active.player} f={frames.at(-1)!} />
          <strong>
            {active.player.name} · #{active.player.id}
          </strong>
          <span>
            {num(active.start, t)} → {num(active.values[slot], t)}
          </span>
          {active.values[slot] != null && (
            <a href={route('profiles', active.player.id, at)}>
              {t.profiles} · {at.day} ↗
            </a>
          )}
        </div>
        {metric !== 'marketValue' && !leagueMetric(metric) && (
          <div className="fm-row">
            {attributes.flatMap((k) => {
              const before = active.before?.attributes?.[k],
                after = at.data.players.find((p) => p.id === active.player.id)?.attributes?.[k];
              return before != null &&
                after != null &&
                (metric === k || (metric === 'total' && active.shared.includes(k)))
                ? [
                    <small key={k}>
                      {growthLabel(k, t)} {before} → {after} ({delta(after - before, t)})
                    </small>,
                  ]
                : [];
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function Development({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const { marked } = usePlayerMarks();
  const [period, setPeriod] = useReadingFilter('analysisPeriod'),
    [key, setKey] = useReadingFilter('growthMetric'),
    [group, setGroup] = useReadingFilter('growthTeam'),
    [cohort, setCohort] = useReadingFilter('growthCohort'),
    [selected, select] = useReadingFilter('growthLines'),
    [sign, setSign] = useReadingFilter('growthSign'),
    [saved, setSaved] = useReadingFilter('watchlist'),
    [q, search] = useReadingFilter('findPlayer');
  const frame = frames.at(-1)!;
  const metrics: Growth[] = [
    'total',
    ...attributes.filter((k) => frame.data.players.some((p) => p.attributes?.[k] != null)),
  ];
  if (frame.editorial.sections.includes('fees') && frame.data.players.some((p) => p.value != null))
    metrics.push('marketValue');
  const source = useMemo(() => {
    const span = spell(frames, period === 'station' || period === 'last').filter((f) =>
      viewEnabled(f.editorial, 'development'),
    );
    return period === 'last' ? span.slice(-2) : span;
  }, [frames, period]);
  if (spell(source).length === source.length) {
    metrics.push(
      ...leagueMetrics.filter((k) => frame.data.stats.some((r) => r.kind === 'league' && r[k] != null)),
    );
  }
  const totals = useMemo(() => development(source, 'total'), [source]);
  // A short run of episodes can have static attributes. Start with observed
  // playing time in that case, leaving every attribute selectable.
  const preferred = totals.some((r) => r.change != null && r.change !== 0)
    ? 'total'
    : metrics.includes('minutes')
      ? 'minutes'
      : metrics.includes('marketValue')
        ? 'marketValue'
        : 'total';
  const metric = metrics.find((m) => m === key) ?? preferred;
  const all = useMemo(
    () => (metric === 'total' ? totals : development(source, metric)),
    [source, metric, totals],
  );
  const cohorts = [...new Set(all.flatMap((r) => (r.player.born ? [r.player.born.slice(0, 4)] : [])))].sort();
  const filtered = all.filter(
    ({ player: p }) =>
      (!saved || marked.has(p.id)) &&
      (!group || (group === 'loan' ? p.loan : p.group === group)) &&
      (!cohort || p.born?.startsWith(cohort)) &&
      foldName([p.name, p.id, p.position].join(' ')).includes(foldName(q)),
  );
  const list = filtered.filter(
    (r) => source.length === 1 || !sign || (r.change != null && Math.sign(r.change) === Number(sign)),
  );
  const options = list.filter((r) => r.change != null);
  const series = selected
    ? selected
        .split(',')
        .flatMap((id) => options.find((r) => r.player.id === id) ?? [])
        .slice(0, 4)
    : options.slice(0, 3);
  const ids = series.map((r) => r.player.id);
  const stats = useMemo(() => scorebook(frame.data), [frame.data]);
  const first = source.length === 1;
  const highlights = list
    .filter((r) => r.finish != null)
    .sort((a, b) => b.finish! - a.finish!)
    .slice(0, 3);
  const rank = first ? list.slice().sort((a, b) => (b.finish ?? -Infinity) - (a.finish ?? -Infinity)) : list;
  return (
    <>
      <section className="fm-card fm-stack fm-growth">
        <header className="fm-edition-head">
          <div>
            <small className="fm-kicker">
              {clubName(frame.data)} / {frame.season}
            </small>
            <h2>{t.development}</h2>
          </div>
          <b>{first ? frame.day : source[0]!.day + ' – ' + frame.day}</b>
        </header>
        <div className="fm-controls">
          <label>
            {t.periodFM}
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="">{t.season}</option>
              <option value="last">{t.sinceSave}</option>
              <option value="station">{t.sinceStart}</option>
            </select>
          </label>
          <Team players={all.map((r) => r.player)} group={group} set={setGroup} loans />
          <label>
            {t.metric}
            <select value={metric} onChange={(e) => setKey(e.target.value)}>
              {metrics.map((m) => (
                <option key={m} value={m}>
                  {growthLabel(m, t)}
                </option>
              ))}
            </select>
          </label>
          {cohorts.length > 0 && (
            <label>
              {t.birthYear}
              <select value={cohort} onChange={(e) => setCohort(e.target.value)}>
                <option value="">{t.all}</option>
                {cohorts.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="fm-row">
          <input
            aria-label={t.findFootballer}
            placeholder={t.findFootballer}
            type="search"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <label className="fm-check">
            <input type="checkbox" checked={!!saved} onChange={() => setSaved(saved ? '' : '1')} />★{' '}
            {t.watchPlayers}
          </label>
        </div>
        {first ? (
          <>
            <div className="fm-line">
              <strong>
                {t.snapshotFM} · {growthLabel(metric, t)}
              </strong>
              <small>{t.nextSaveFM}</small>
            </div>
            <div className="fm-growth-leads">
              {highlights.map(({ player: p, finish }, i) => (
                <a key={p.id} data-unit={positionUnit(p)} href={route('profiles', p.id, frame)}>
                  <span aria-hidden="true">0{i + 1}</span>
                  <Portrait p={p} f={frame} />
                  <div>
                    <strong>{p.name}</strong>
                    <small>{[p.position, teamName(p.group, t)].filter(Boolean).join(' · ')}</small>
                  </div>
                  <b>{num(finish, t)}</b>
                </a>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="fm-row fm-trends">
              {(['', '1', '0', '-1'] as const).map((v, i) => (
                <button
                  className="btn small"
                  key={v}
                  type="button"
                  aria-pressed={v === sign}
                  onClick={() => setSign(v)}
                >
                  {[t.all, t.growing, t.stableFM, t.falling][i]} ·{' '}
                  {
                    filtered.filter((r) => !v || (r.change != null && Math.sign(r.change) === Number(v)))
                      .length
                  }
                </button>
              ))}
            </div>
            {!all.some((r) => r.change != null) && <p>{t.twoRequired}</p>}
            <Race rows={series} frames={source} route={route} metric={metric} />
          </>
        )}
      </section>
      <section className="fm-card fm-stack">
        <h2>
          {t.player} · {list.length}
        </h2>
        {!first && (
          <small>
            {t.lineChoice} · {t.excludedFM} {list.length - options.length}
          </small>
        )}
        {list.length ? (
          <div
            className="fm-table fm-journal fm-progress-table"
            tabIndex={0}
            role="region"
            aria-label={t.development}
          >
            <table>
              <caption>{growthLabel(metric, t)}</caption>
              <thead>
                <tr>
                  {(first
                    ? [t.player, t.snapshotFM, t.roleTopFM, t.appearances, t.minutes, t.birthYear]
                    : [t.player, t.trendLabel, 'Δ', source[0]!.day, frame.day, t.birthYear]
                  ).map((s, i) => (
                    <th scope="col" key={i}>
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rank.map(({ player: p, change, start, finish, values }) => {
                  const r = stats.read(p.id),
                    best = strongest(p)[0];
                  const max = Math.max(1, ...values.map((v) => v ?? 0)),
                    min = Math.min(...values.map((v) => v ?? max));
                  const checked = ids.includes(p.id);
                  return (
                    <tr key={p.id} data-selected={checked || undefined}>
                      <th scope="row">
                        <PlayerLine
                          p={p}
                          f={frame}
                          route={route}
                          star
                          extra={first && r ? sourceName(r.kind, t) : undefined}
                        />
                      </th>
                      {first ? (
                        <>
                          <td>
                            <strong>{num(finish, t)}</strong>
                          </td>
                          <td>
                            {best ? (
                              <span className="fm-best">
                                {attrName(best, t)} <b>{p.attributes![best]}</b>
                              </span>
                            ) : (
                              '–'
                            )}
                          </td>
                          <td>{num(r?.appearances, t)}</td>
                          <td>{num(r?.minutes, t)}</td>
                        </>
                      ) : (
                        <>
                          <td>
                            <div className="fm-trace">
                              <input
                                type="checkbox"
                                aria-label={t.trendLabel + ' · ' + p.name + ' #' + p.id}
                                checked={checked}
                                disabled={change == null || (!checked && ids.length >= 4)}
                                onChange={() =>
                                  select(
                                    (checked ? ids.filter((id) => id !== p.id) : [...ids, p.id]).join(',') ||
                                      '-',
                                  )
                                }
                              />
                              {change != null && (
                                <svg
                                  aria-hidden="true"
                                  width="70"
                                  height="26"
                                  viewBox="0 0 70 26"
                                  data-trend={Math.sign(change)}
                                >
                                  <path
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    fill="none"
                                    d={values
                                      .map((v, i) =>
                                        v == null
                                          ? ''
                                          : (values[i - 1] == null ? 'M' : 'L') +
                                            (3 + (64 * i) / (values.length - 1)) +
                                            ',' +
                                            (max === min ? 13 : 23 - (20 * (v - min)) / (max - min)),
                                      )
                                      .join(' ')}
                                  />
                                </svg>
                              )}
                            </div>
                          </td>
                          <td>
                            <strong data-trend={change != null ? Math.sign(change) : 0}>
                              {delta(change, t)}
                            </strong>
                          </td>
                          <td>{num(start, t)}</td>
                          <td>{num(finish, t)}</td>
                        </>
                      )}
                      <td>{p.born?.slice(0, 4) ?? '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p>{t.missing}</p>
        )}
      </section>
    </>
  );
}
