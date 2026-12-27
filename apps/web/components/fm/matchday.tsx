import type { Frame } from '@aera/core/fm';
import { foldName, type Fixture, type Route } from '@/lib/fm-analysis';
import { clubTeams, teamOf, recorded } from '@/lib/fm-scorebook';
import { useMessages } from '../i18n';
import { useReadingFilter } from './reading';
import { useClubArt } from './photography';
import { clubName } from './common';
import { shortName, teamName, type Words } from './player-print';

const competitionName = (m: Fixture, t: Words) =>
  /^#\d+$/.test(m.competition) ? t.competition + ' ' + m.competition.slice(1) : m.competition;
const venue = (m: Fixture, f: Frame) =>
  m.stadium?.startsWith('#') ? f.places?.games?.[m.id]?.stadium : m.stadium;
function date(day: string, t: Words, month = false) {
  return new Date(day + 'T00:00:00Z').toLocaleDateString(
    t.intl,
    month
      ? { month: 'long', year: 'numeric', timeZone: 'UTC' }
      : { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' },
  );
}
type TicketProps = { f: Frame; m: Fixture; route?: Route; side?: number };
export function Ticket({ f, m, route, side }: TicketProps) {
  const { fm: t } = useMessages();
  const crest = useClubArt(f);
  const played = recorded(m, f.day);
  const home = side ?? teamOf(m, f.data, clubTeams(f.data))?.side;
  const stamp = (club: string, i: number) =>
    i === home && crest ? (
      <img alt="" src={crest.src} />
    ) : (
      <span aria-hidden="true" className="fm-stamp">
        {shortName(club)}
      </span>
    );
  const score = played ? m.homeGoals + ' : ' + m.awayGoals : '–';
  const label = m.home + ' ' + score + ' ' + m.away;
  const stadium = venue(m, f);
  const teams = (
    <>
      <span>
        {stamp(m.home, 0)}
        {m.home}
      </span>{' '}
      <b>{score}</b>{' '}
      <span>
        {stamp(m.away, 1)}
        {m.away}
      </span>
    </>
  );
  const inside = (
    <>
      <div>
        <span>{route ? (played ? t.lastMatch : t.nextMatch) : competitionName(m, t)}</span>
        <time dateTime={m.day}>
          {date(m.day, t)} · {m.day.slice(0, 4)}
        </time>
      </div>
      {route ? (
        <div className="fm-teams">{teams}</div>
      ) : (
        <h2 className="fm-teams" aria-label={label}>
          {teams}
        </h2>
      )}
      <footer>
        {[route && competitionName(m, t), m.stage, stadium].filter(Boolean).join(' · ')}
        {route && <span aria-hidden="true">↗</span>}
      </footer>
    </>
  );
  return route ? (
    <a className="fm-match-ticket" data-played={played} href={route('matches', m.id)}>
      {inside}
    </a>
  ) : (
    <header className="fm-match-ticket" data-played={played}>
      {inside}
    </header>
  );
}
export function Matchday({ matches, f, route }: { matches: Fixture[]; f: Frame; route: Route }) {
  const { fm: t } = useMessages();
  const [q, set] = useReadingFilter('findMatch'),
    [competition, change] = useReadingFilter('leagueFilter'),
    [place, choose] = useReadingFilter('place'),
    [status, switchStatus] = useReadingFilter('matchState'),
    [video, toggle] = useReadingFilter('videoOnly'),
    [team, select] = useReadingFilter('matchTeam');
  const s = f.data;
  const groups = clubTeams(s);
  const games = matches.map((m) => {
    const ours = teamOf(m, s, groups);
    const done = recorded(m, f.day);
    const result =
      !ours || !done ? undefined : Math.sign((m.homeGoals! - m.awayGoals!) * (ours.side === 0 ? 1 : -1));
    return { m, done, result, ...ours };
  });
  const selected =
    team === 'all' || groups.has(team) ? team : games.some((g) => g.id === s.team) ? s.team : 'all';
  const nameOf = (id: string) =>
    id === s.team ? t.firstTeamFM : (teamName(groups.get(id), t) ?? t.team + ' ' + id);
  const pool = games.filter((g) => selected === 'all' || g.id === selected);
  const competitions = new Map(pool.map(({ m }) => [m.competition, competitionName(m, t)]));
  const filtered = pool.filter(
    ({ m, done, side }) =>
      (!competition || m.competition === competition) &&
      (!video || m.video) &&
      (!place || side === Number(place)) &&
      (!status || (status === 'played') === done) &&
      foldName(
        [
          m.home,
          m.away,
          m.competition,
          competitionName(m, t),
          m.stage,
          m.day,
          m.stadium,
          venue(m, f),
          done ? m.homeGoals + ' : ' + m.awayGoals : '',
        ].join(' '),
      ).includes(foldName(q)),
  );
  const months = new Map<string, typeof games>();
  for (const g of filtered) {
    const month = g.m.day.slice(0, 7);
    const list = months.get(month) ?? [];
    list.push(g);
    months.set(month, list);
  }
  const last = filtered.findLast((g) => g.done),
    next = filtered.find((g) => !g.done);
  function record(rows: typeof games) {
    const past = rows.filter((g) => g.result != null);
    if (!past.length) return null;
    return (
      <span className="fm-results-strip">
        {[1, 0, -1].map((v, i) => (
          <span data-result={v} key={v}>
            <b>{past.filter((g) => g.result === v).length}</b>{' '}
            {[t.roundWins, t.cleanDrawFM, t.labelLosses][i]}
          </span>
        ))}
      </span>
    );
  }
  return (
    <section className="fm-stack fm-card fm-matchday">
      <header className="fm-edition-head">
        <div>
          <small className="fm-kicker">
            {clubName(s)} / {f.season}
          </small>
          <h2>{t.matches}</h2>
        </div>
        {record(filtered)}
      </header>
      <div className="fm-match-pair">
        {last && <Ticket f={f} m={last.m} route={route} side={last.side} />}
        {next && <Ticket f={f} m={next.m} route={route} side={next.side} />}
      </div>
      <div className="fm-row fm-roster-filters">
        <input aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => set(e.target.value)} />
        <select
          aria-label={t.team}
          value={selected}
          onChange={(e) => {
            select(e.target.value);
            change('');
          }}
        >
          <option value="all">
            {t.team} · {t.all} ({games.length})
          </option>
          {[...groups.keys()].map((k) => (
            <option key={k} value={k}>
              {nameOf(k)} ({games.filter((g) => g.id === k).length})
            </option>
          ))}
        </select>
        <select aria-label={t.competition} value={competition} onChange={(e) => change(e.target.value)}>
          <option value="">
            {t.competition} · {t.all}
          </option>
          {[...competitions].map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label={t.venue} value={place} onChange={(e) => choose(e.target.value)}>
          <option value="">
            {t.venue} · {t.all}
          </option>
          <option value="0">{t.atHome}</option>
          <option value="1">{t.onRoad}</option>
        </select>
        <select aria-label={t.labelStatus} value={status} onChange={(e) => switchStatus(e.target.value)}>
          <option value="">
            {t.labelStatus} · {t.all}
          </option>
          <option value="played">{t.playedFM}</option>
          <option value="upcoming">{t.upcoming}</option>
        </select>
      </div>
      <div className="fm-line">
        <label className="fm-check">
          <input checked={!!video} type="checkbox" onChange={(e) => toggle(e.target.checked ? '1' : '')} />
          {t.matchVideo}
        </label>
        <small role="status">
          {filtered.length} {t.labelOf} {pool.length} · {t.mapFixturesFM}
        </small>
      </div>
      {!filtered.length && <p>{t.missing}</p>}
      <div className="fm-match-months">
        {[...months].map(([month, rows]) => (
          <section className="fm-month-book" key={month}>
            <header>
              <h3>{date(month + '-01', t, true)}</h3>
              {record(rows)}
            </header>
            {rows.map(({ m, id, side, result, done }) => (
              <a key={m.id} href={route('matches', m.id)} className="fm-fixture-line" data-result={result}>
                <time dateTime={m.day}>{date(m.day, t)}</time>
                <small>
                  {[competitionName(m, t), m.stage, id && selected === 'all' ? nameOf(id) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <span data-ours={side === 0}>{m.home}</span>
                <strong>{done ? m.homeGoals + ' : ' + m.awayGoals : '–'}</strong>
                <span data-ours={side === 1}>{m.away}</span>
                <small>{venue(m, f)}</small>
                <b aria-hidden="true">{m.video ? '▶' : '↗'}</b>
              </a>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
export function MatchNumbers({ m }: { m: Fixture }) {
  const { fm: t } = useMessages();
  const rows: [string, number[] | undefined][] = [
    ['xG', m.xg],
    [t.shots, m.shots],
    [t.onTargetFM, m.onTarget],
    [t.possessionFM, m.possession],
    [t.passesFM, m.passes],
    [t.completedFM, m.completed],
    [t.cornersFM, m.corners],
    [t.foulsFM, m.fouls],
    [t.labelYellow, m.yellowCards],
    [t.labelRed, m.redCards],
  ];
  if (!rows.some(([, v]) => v)) return null;
  return (
    <dl className="fm-facts fm-match-figures">
      {rows.map(([k, v]) => {
        if (!v) return null;
        const total = v[0]! + v[1]!,
          share = total ? (100 * v[0]!) / total : 0;
        return (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <span>
                {v.map((n) => n.toLocaleString(t.intl) + (v === m.possession ? ' %' : '')).join(' / ')}
              </span>
              <i aria-hidden="true" data-empty={!total}>
                <i style={{ width: share + '%' }} />
              </i>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
