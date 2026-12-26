'use client';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  type Magazine,
  viewEnabled,
  type Section,
  type Frame,
  type Snapshot,
  milestones,
  changes,
  pitchShape,
  cupTree,
  managerIntervals,
} from '@aera/core/fm';
import { distinctions, foldName, sideOf, type Route } from '@/lib/fm-analysis';
import {
  Contents,
  FlipSection,
  PlayerMarks,
  ReaderTools,
  Star,
  TurnPage,
  usePlayerMarks,
} from './navigation';
import { filterKeys, useReadingFilter } from './reading';
import { DataCenter, Development, Leaders } from './analysis';
import { CareerSummary, StationSeasons, Alumni } from './career';
import { mediaPath } from '@/lib/images';
import { Brand } from '../brand';
import { useMessages, LanguageSwitch } from '../i18n';
import { Check, eventName, field, form, path, clubName, useSend } from './common';
import { Lineup, Pitch, PreviewCard } from './lineup';
import { Community, Offers } from './community';

type Match = Snapshot['matches'][number];
function URLLink({
  href,
  children,
  thumbnail,
}: {
  href?: string;
  children: ReactNode;
  thumbnail?: string | null;
}) {
  const url = href ? URL.parse(href) : null;
  const at =
    url?.searchParams.get('t') ?? url?.searchParams.get('start') ?? url?.searchParams.get('time_continue');
  return url ? (
    <a href={href} rel="noreferrer" target="_blank" className="fm-video">
      {thumbnail && <img alt="" src={mediaPath(thumbnail)} width="112" height="63" loading="lazy" />}
      {children}
      {at ? ' · ' + at + (/^\d+$/.test(at) ? ' s' : '') : ''} ↗
    </a>
  ) : null;
}
const matchLabel = (m: Match) =>
  m.home + ' ' + (m.homeGoals !== undefined ? m.homeGoals + ' : ' + m.awayGoals : '–') + ' ' + m.away;
const value = (v: unknown, locale: string) =>
  typeof v === 'number' ? v.toLocaleString(locale, { maximumFractionDigits: 2 }) : String(v ?? '–');
const league = (s: Snapshot, p: string) =>
  s.stats.find((r) => r.player === p && r.kind === 'league' && r.team === s.team);
function Facts({ items }: { items: [string, unknown][] }) {
  const { fm: t } = useMessages();
  return (
    <dl className="fm-facts">
      {items.map(([k, v], i) => (
        <div key={k + i}>
          <dt>{k}</dt>
          <dd>{value(v, t.intl)}</dd>
        </div>
      ))}
    </dl>
  );
}
function Table({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption: string }) {
  const { fm: t } = useMessages();
  return rows.length ? (
    <div className="fm-table" role="region" aria-label={caption} tabIndex={0}>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th scope="col" key={i}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v ?? '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>{t.missing}</p>
  );
}
function MatchList({ matches, route }: { matches: Match[]; route: Route }) {
  const { fm: t } = useMessages();
  return matches.length ? (
    <div className="fm-fixtures">
      {matches.map((m) => (
        <a key={m.id} href={route('matches', m.id)}>
          <small>
            {m.day} · {m.competition} {m.stage}
          </small>
          <span>{m.home}</span>
          <strong>{m.homeGoals !== undefined ? m.homeGoals + ' : ' + m.awayGoals : '–'}</strong>
          <span>{m.away}</span>
        </a>
      ))}
    </div>
  ) : (
    <p>{t.missing}</p>
  );
}
type ReaderProps = {
  v: Magazine;
  origin: string;
  signed: boolean;
  preview: string;
};
export function Reader(props: ReaderProps) {
  return (
    <PlayerMarks key={props.v.book.id} book={props.v.book.id}>
      <IssueReader {...props} />
    </PlayerMarks>
  );
}
function IssueReader({ v, origin, signed, preview }: ReaderProps) {
  const { fm: t } = useMessages(),
    q = useSearchParams(),
    { send, message } = useSend();
  const { book: b, reader } = v,
    frames = [...(v.earlier ?? []), ...v.frames],
    f = frames.at(-1),
    s = f?.data,
    e = f?.editorial;
  const show = q.get('intermediate') === '1';
  const section = q.get('section') || 'cover',
    id = q.get('detail') ?? '';
  const route: Route = (k, detail, at) => {
    const url = new URLSearchParams(q.toString());
    if (k !== 'archive' || at) url.delete('vs');
    if (k !== 'archive') url.delete('q');
    if (k !== section || detail) for (const key of filterKeys) url.delete(key);
    url.delete('kasse');
    url.delete('share');
    url.set('section', k);
    if (detail) url.set('detail', detail);
    else url.delete('detail');
    if (at) {
      url.set('stand', at.lineage);
      url.delete('season');
    }
    return '?' + url;
  };
  const home = origin + path(b);
  const login = origin + '/anmelden?weiter=' + encodeURIComponent(path(b) + (q.size ? '?' + q : ''));
  const current = reader?.episode ?? f?.episode;
  const progress = (args: object) => send({ op: 'progress', book: b.id, episode: current, ...args });
  const saved = reader?.saved ?? [];
  const has = (k: Section) => !!e?.sections.includes(k);
  const tabs = (
    [
      'cover',
      'journey',
      'season',
      'matches',
      'squad',
      'profiles',
      'datacenter',
      'development',
      'club',
      'transfers',
      'world',
      'honours',
      'paper',
      'archive',
      'lineup',
      'sponsors',
      'board',
      'market',
      'community',
      'manager',
      'quiz',
    ] as const
  ).filter(
    (k) =>
      (k === 'datacenter' || k === 'development'
        ? !!e && viewEnabled(e, k)
        : has(k === 'manager' || k === 'quiz' ? 'community' : k)) &&
      !(k === 'lineup' && !signed && !b.guest_lineup && !v.shared) &&
      !(k === 'profiles' && has('squad') && section !== 'profiles'),
  );
  const selected = tabs.find((k) => k === section) ?? tabs[0]!;
  const last = frames.findLast((h) => h.episode === reader?.episode);
  const fixtures = [
    ...new Map(
      frames
        .filter((h) => h.season === f?.season)
        .flatMap((h) => h.data.matches.map((m) => [m.id, m] as const)),
    ).values(),
  ].sort((a, b) => a.day.localeCompare(b.day));
  const clubFixtures = fixtures.filter((m) => s && sideOf(m, s) != null);
  const played = clubFixtures.filter((m) => m.homeGoals !== undefined),
    future = clubFixtures.filter((m) => m.homeGoals === undefined);
  const chosen = fixtures.find((m) => m.id === id);
  const game = (m: Match) =>
    frames.find((h) => h.data.matches.some((g) => g.id === m.id && g.homeGoals !== undefined)) ?? f;
  const nav: Route = (k, detail, at) =>
    route(
      k,
      detail,
      at ??
        (k === 'matches' && detail
          ? game(fixtures.find((m) => m.id === detail) ?? ({ id: detail } as Match))
          : undefined),
    );
  const name = (id: string) =>
    frames.findLast((h) => h.data.players.some((p) => p.id === id))?.data.players.find((p) => p.id === id)
      ?.name ?? '–';
  const person = (id: string, at?: Frame) => {
    const label = at ? (at.data.players.find((p) => p.id === id)?.name ?? '–') : name(id);
    return has('profiles') ? <a href={route('profiles', id, at)}>{label}</a> : label;
  };
  const navigation = { tabs, selected, route };
  return (
    <main
      id="inhalt"
      className="fm fm-public fm-stack"
      data-fm-book={b.slug}
      data-fm-episode={f?.episode ?? v.locked.at(-1)?.issue}
      style={{ '--fm-color': b.color } as React.CSSProperties}
    >
      {message}
      <header className="fm-bar">
        <Brand />
        {v.retained ? (
          <a href="/mein-heft">{t.orders}</a>
        ) : (
          <a href={origin + '/c/' + b.handle}>@{b.handle}</a>
        )}
        <div className="fm-row">
          {f && <ReaderTools frames={frames} route={route} />}
          <LanguageSwitch />
          <a className="btn small" href={signed ? origin + '/mein-heft' : login}>
            {signed ? t.mine : t.login}
          </a>
        </div>
      </header>
      {preview && (
        <p className="fm-alert">
          {t.preview} · {preview}
        </p>
      )}
      <div className="fm-mast">
        <div>
          <small>
            {t.title} / {b.mode === 'simulation' ? 'SIMULATION' : 'FOOTBALL MANAGER'}{' '}
            {b.archived ? '· ' + t.archive : ''}
          </small>
          <h1>{b.title}</h1>
        </div>
        {f && (
          <TurnPage v={v} f={f} route={route} selected={selected} detail={id}>
            <details className="fm-progress">
              <summary>
                {t.episode} {f.episode} · {f.day} ⌄
              </summary>
              <div className="fm-card fm-stack">
                <label>
                  {t.episode}
                  <select
                    value={f.lineage}
                    onChange={(e) =>
                      location.assign(
                        route(selected, selected === 'profiles' ? id : '', { lineage: e.target.value }),
                      )
                    }
                  >
                    {v.index.map((i) => (
                      <option key={i.id} value={i.lineage}>
                        #{i.episode} · {i.day}
                      </option>
                    ))}
                  </select>
                </label>
                {signed ? (
                  <>
                    <form
                      className="fm-stack"
                      onSubmit={form(async (d) => {
                        const episode = Number(d.get('episode'));
                        const r = await progress({
                          episode,
                          ...(v.retained ? {} : { favorite: d.has('favorite'), topics: d.getAll('topics') }),
                        });
                        if (r) location.assign(home);
                      })}
                    >
                      <label>
                        {t.progress}
                        <input name="episode" type="number" min={1} defaultValue={f.episode} required />
                      </label>
                      {!v.retained && (
                        <>
                          <Check name="favorite" label={t.favorite} initial={reader?.favorite} />
                          <Check
                            name="topics"
                            value="edition"
                            label={t.newIssues}
                            initial={reader?.topics.includes('edition')}
                          />
                          <Check
                            name="topics"
                            value="result"
                            label={t.results}
                            initial={reader?.topics.includes('result')}
                          />
                          <Check
                            name="topics"
                            value="sponsor"
                            label={t.labelSponsorships}
                            initial={reader?.topics.includes('sponsor')}
                          />
                          <Check
                            name="topics"
                            value="digest"
                            label={t.digest}
                            initial={reader?.topics.includes('digest')}
                          />
                          <Check
                            name="topics"
                            value="push"
                            label={t.fmPush}
                            initial={reader?.topics.includes('push')}
                          />
                        </>
                      )}
                      <button className="btn primary">{t.save}</button>
                    </form>
                    {!v.retained && (
                      <button
                        className="btn"
                        onClick={() =>
                          progress({
                            saved: saved.includes(f.lineage)
                              ? saved.filter((x) => x !== f.lineage)
                              : [...saved, f.lineage],
                          })
                        }
                      >
                        {saved.includes(f.lineage) ? t.unmark : t.bookmark}
                      </button>
                    )}
                  </>
                ) : (
                  <a href={login}>{t.login}</a>
                )}
              </div>
            </details>
          </TurnPage>
        )}
      </div>
      {f && s && e && (
        <>
          <Contents {...navigation} />
          {(v.historyLimited || v.index.length > v.frames.length) && (
            <div className="fm-inset fm-row">
              <span>
                {v.historyLimited && <strong>{t.historyLimited} </strong>}
                {frames[0]?.day} – {f.day} · {frames.length} {t.labelOf} {v.index.length} {t.labelSaves}{' '}
              </span>
              <select
                aria-label={t.labelLoadEarlierEpisode}
                value={f.lineage}
                onChange={(e) => location.assign(route(selected, id, { lineage: e.target.value }))}
              >
                {v.index.map((a) => (
                  <option key={a.lineage} value={a.lineage}>
                    #{a.episode} · {a.day} · {a.season}
                  </option>
                ))}
              </select>
            </div>
          )}
          {selected === 'cover' && (
            <>
              <div className="fm-front">
                <article className="fm-hero">
                  {(e.cover || b.cover) && <img src={mediaPath((e.cover || b.cover)!)} alt="" />}
                  <div>
                    <small>
                      {clubName(s)} · {s.league} · {f.season}
                    </small>
                    <h2>{e.headline || b.title}</h2>
                    <p>{e.teaser || b.description}</p>
                    <div className="fm-row">
                      {played.length > 0 && (
                        <a className="btn" href={nav('matches', played.at(-1)!.id)}>
                          {t.matchReport} →
                        </a>
                      )}
                      {e.video && (
                        <URLLink href={e.video} thumbnail={e.thumbnail}>
                          Video
                        </URLLink>
                      )}
                    </div>
                  </div>
                </article>
                <aside className="fm-card fm-stack">
                  <small>
                    {t.matches} / {s.day}
                  </small>
                  <h2>{clubName(s)}</h2>
                  <p>
                    {s.manager} · {s.league}
                  </p>
                  <div className="fm-form" aria-label={t.labelForm}>
                    {played.slice(-5).map((m) => {
                      const home = sideOf(m, s) === 0;
                      const margin = (m.homeGoals! - m.awayGoals!) * (home ? 1 : -1);
                      return (
                        <a
                          href={nav('matches', m.id)}
                          key={m.id}
                          data-win={Math.sign(margin)}
                          title={matchLabel(m)}
                        >
                          {margin > 0 ? 'S' : margin === 0 ? 'U' : 'N'}
                        </a>
                      );
                    })}
                  </div>
                  <MatchList matches={[...played.slice(-1), ...future.slice(0, 1)]} route={nav} />
                  {has('matches') && <a href={route('matches')}>{t.allMatches} →</a>}
                </aside>
              </div>
              {e.story && <article className="fm-card fm-story">{e.story}</article>}
              <div className="fm-grid">
                {(
                  [
                    'journey',
                    'season',
                    'squad',
                    'datacenter',
                    'development',
                    'community',
                    'archive',
                    'paper',
                  ] as const
                )
                  .filter((k) => tabs.includes(k))
                  .map((k) => (
                    <a className="fm-card fm-link" key={k} href={route(k)}>
                      {t[k]} <span>↗</span>
                    </a>
                  ))}
              </div>
              <section className="fm-card">
                <h2>{t.archive}</h2>
                {frames
                  .slice(-4)
                  .reverse()
                  .map((a) => (
                    <a className="fm-line" href={route('cover', undefined, a)} key={a.id}>
                      <small>
                        #{a.episode} · {a.day}
                      </small>
                      <strong>{a.editorial.headline || clubName(a.data)}</strong>
                      <span>→</span>
                    </a>
                  ))}
              </section>
              {last && (
                <a href={route('cover', undefined, last)}>
                  {t.labelContinueReading}
                  {last.episode} →
                </a>
              )}
            </>
          )}
          {selected === 'matches' &&
            (chosen ? (
              <article className="fm-card fm-stack">
                <small>
                  {chosen.competition} · {chosen.day} · {chosen.stadium}
                </small>
                <h2>{matchLabel(chosen)}</h2>
                <p className="fm-story">{chosen.report}</p>
                <Facts
                  items={[
                    [t.team, chosen.formation],
                    ['xG', chosen.xg?.join(' / ')],
                    [t.shots, chosen.shots?.join(' / ')],
                  ]}
                />
                {chosen.events.map((v, i) => (
                  <div className="fm-line" key={i}>
                    <strong>{v.minute ?? '–'}′</strong>
                    {person(v.player)}
                    <span>
                      {
                        {
                          goal: t.labelGoal,
                          assist: t.labelAssist,
                          red: t.labelRed,
                          yellow: t.labelYellow,
                          in: t.labelSubbedOn,
                          out: t.labelSubbedOff,
                          start: t.labelStartingEleven,
                          captain: t.captain,
                        }[v.type]
                      }{' '}
                      {v.note}
                    </span>
                  </div>
                ))}
                <Table
                  caption={t.labelLineUpAndPerformance}
                  head={[t.player, t.minutes, t.goals, t.assists, t.rating]}
                  rows={chosen.performances.map((p) => [
                    person(p.player),
                    p.minutes,
                    p.goals,
                    p.assists,
                    p.rating,
                  ])}
                />
                <URLLink href={chosen.video || e.video}>Video</URLLink>
                <a href={route('matches')}>← {t.matches}</a>
              </article>
            ) : (
              <Calendar matches={fixtures} s={s} route={nav} />
            ))}
          {selected === 'season' && <Season frames={frames} route={nav} />}
          {selected === 'datacenter' && <DataCenter frames={frames} route={route} />}
          {selected === 'development' && <Development frames={frames} route={route} />}
          {selected === 'journey' && <Journey frames={frames} route={route} />}
          {(selected === 'squad' || selected === 'profiles') &&
            (id ? (
              <Profile
                frames={frames}
                id={id}
                route={nav}
                sponsors={has('sponsors')}
                community={has('community')}
              />
            ) : (
              <Roster frames={frames} route={route} person={person} />
            ))}
          {selected === 'club' && (
            <div className="fm-grid">
              {s.clubs
                .filter((c) => c.id === s.club)
                .map((c) => (
                  <article className="fm-card" key={c.id}>
                    <h2>{c.name}</h2>
                    <Facts
                      items={[
                        [t.club, c.country],
                        [t.stadium, c.stadium],
                        [t.labelFacilities, c.facilities],
                        [t.staff, c.staff],
                        [t.labelAcademy, c.youth],
                        [t.labelSeasonGoals, c.goals],
                      ]}
                    />
                  </article>
                ))}
            </div>
          )}
          {selected === 'transfers' && (
            <section className="fm-card fm-stack">
              <Table
                caption={t.transfers}
                head={[t.date, t.player, t.from, t.to, t.loan, t.transferFee]}
                rows={s.transfers.map((r) => [
                  r.day,
                  person(r.player),
                  r.from,
                  r.to,
                  r.loan === undefined ? '–' : r.loan ? t.labelYes : t.labelNo,
                  value(r.fee, t.intl),
                ])}
              />
              {s.transfers.length > 0 && s.transfers.every((r) => r.fee != null) && (
                <p>
                  {t.labelNetTransfers}{' '}
                  {value(
                    s.transfers.reduce(
                      (n, r) => n + (r.from === clubName(s) ? r.fee! : r.to === clubName(s) ? -r.fee! : 0),
                      0,
                    ),
                    t.intl,
                  )}
                </p>
              )}
              {has('budget') && (
                <Table
                  caption={t.budget}
                  head={[t.labelMonth, t.labelBudget, t.labelIncome, t.labelExpenses, t.labelBalance]}
                  rows={s.finances.map((r) => [
                    r.month,
                    value(r.budget, t.intl),
                    value(r.income, t.intl),
                    value(r.expenses, t.intl),
                    value(r.balance, t.intl),
                  ])}
                />
              )}
              <Table
                caption={t.labelContracts}
                head={[t.player, t.labelUntil, t.wages]}
                rows={s.players
                  .filter((p) => p.contract || p.wage != null)
                  .map((p) => [person(p.id), p.contract, value(p.wage, t.intl)])}
              />
              <small>{t.labelFiguresInSavedUnits}</small>
            </section>
          )}
          {selected === 'world' && (
            <section className="fm-card fm-stack">
              <h2>{t.world}</h2>
              <WorldHistory frames={frames} route={route} />
              {s.clubs.map((c) => (
                <div className="fm-line" key={c.id}>
                  <strong>{c.name}</strong>
                  <span>
                    {c.country} · {c.stadium}
                  </span>
                  <span>{c.national ? t.labelNationalTeam : ''}</span>
                </div>
              ))}
              <Table
                caption={t.labelTopScorersLeague}
                head={[t.player, t.team, t.goals]}
                rows={s.stats
                  .filter((r) => r.kind === 'league' && r.goals != null)
                  .sort((a, b) => b.goals! - a.goals!)
                  .slice(0, 40)
                  .map((r) => [person(r.player), r.team, r.goals])}
              />
            </section>
          )}
          {selected === 'honours' && (
            <div className="fm-grid">
              {v.rounds
                .filter((r) => r.result && r.ranking?.some((x) => x.winner))
                .map((r) => {
                  const at = frames.find((a) => a.id === r.resolved_id);
                  return (
                    <article key={r.id} className="fm-card fm-stack">
                      <small>
                        {t.supporterAward} · {at?.season}
                      </small>
                      <h2>{r.rules.title}</h2>
                      {r.ranking
                        ?.filter((x) => x.winner)
                        .map((x) => (
                          <p key={x.participant}>
                            {x.name || t.gameYou} · {x.points} {t.points}
                          </p>
                        ))}
                      <a href={route('community', '', at) + '#round-' + r.id}>
                        #{at?.episode} · {t.labelViewResults} ↗
                      </a>
                    </article>
                  );
                })}
              {distinctions(frames)
                .toReversed()
                .map(({ f: a, h }, i) => (
                  <article className="fm-card fm-stack" key={a.id + i}>
                    <small>
                      {a.season} ·{' '}
                      {
                        {
                          title: t.heading,
                          match: t.editorMatch,
                          final: t.editorFinal,
                          legend: t.editorLegend,
                          record: t.streamRecord,
                          award: t.labelAward,
                        }[h.kind]
                      }
                    </small>
                    <h2>{h.title}</h2>
                    <p>{h.story}</p>
                    {h.player && person(h.player, a)}
                    {h.match && <a href={route('matches', h.match, a)}>{t.matches}</a>}
                    <a href={route('cover', undefined, a)}>
                      #{a.episode} · {a.day}
                    </a>
                    {h.player &&
                      v.rounds
                        .filter((r) => r.rules.players.includes(h.player!) && r.result)
                        .map((r) => (
                          <a key={r.id} href={route('community', h.player)}>
                            {r.rules.title} ·{' '}
                            {r.result?.winners?.includes(h.player!) ? t.labelWon : t.labelViewResults} ↗
                          </a>
                        ))}
                    {h.player &&
                      v.entries
                        .filter((x) => x.body.player === h.player && x.kind !== 'name')
                        .map((x) => (
                          <a key={x.id} href={route(x.kind === 'transfer' ? 'market' : 'board', h.player)}>
                            {x.body.text}
                          </a>
                        ))}
                    <URLLink href={h.video || a.editorial.video}>Video</URLLink>
                  </article>
                ))}
              {!frames.some((h) => h.data.honours.length) &&
                !v.rounds.some((r) => r.ranking?.some((x) => x.winner)) && <p>{t.missing}</p>}
            </div>
          )}
          {selected === 'archive' && (
            <section className="fm-card fm-stack">
              <form
                className="fm-row"
                onSubmit={form((d) => {
                  const next = new URL(location.href);
                  next.searchParams.set('q', field(d, 'q'));
                  location.assign(next);
                })}
              >
                <input
                  aria-label={t.search}
                  placeholder={t.search}
                  defaultValue={q.get('q') ?? ''}
                  maxLength={100}
                  name="q"
                />
                <button className="btn">{t.search}</button>
                <label className="fm-check">
                  <input
                    type="checkbox"
                    checked={show}
                    onChange={() => {
                      const url = new URL(location.href);
                      url.searchParams.set('intermediate', show ? '0' : '1');
                      location.assign(url);
                    }}
                  />
                  {t.intermediate}
                </label>
              </form>
              {!v.archive.some((a) => show || !a.intermediate) && <p role="status">{t.noResults}</p>}
              {v.archive
                .filter((a) => show || !a.intermediate)
                .reverse()
                .map((a) => (
                  <div className="fm-line" key={a.id}>
                    <a href={route('cover', undefined, a)}>
                      <strong>
                        #{a.episode} · {a.headline || a.season}
                      </strong>
                      <p>
                        {a.day} · {a.season} · v{a.revision} {a.correction}
                      </p>
                    </a>
                    <URLLink href={a.video} thumbnail={a.thumbnail}>
                      Video
                    </URLLink>
                  </div>
                ))}
              {v.archive.some((x) => x.id !== f.id) && <Compare v={v} route={route} />}
              <p>{e.source}</p>
              {v.index.length > 1 && (
                <select
                  aria-label={t.season}
                  value={q.get('season') ?? ''}
                  onChange={(e) => {
                    const next = new URL(location.href);
                    next.searchParams.set('season', e.target.value);
                    location.assign(next);
                  }}
                >
                  <option value="">{t.season}</option>
                  {[...new Set(v.index.map((i) => i.season))].map((season) => (
                    <option key={season}>{season}</option>
                  ))}
                </select>
              )}
            </section>
          )}
          {selected === 'paper' && (
            <article className="fm-card fm-stack">
              <h2>{e.headline || t.paper}</h2>
              <p className="fm-story">{e.paper || t.missing}</p>
              {!!v.quotations?.length && (
                <section>
                  <h3>{t.fanVoices}</h3>
                  {v.quotations.map((q, i) => (
                    <blockquote key={i}>
                      «{q.text}»{' '}
                      <a href={route(q.section, '', q)}>
                        {q.name} · #{q.episode} ↗
                      </a>
                    </blockquote>
                  ))}
                </section>
              )}
              {!!v.sources?.length && (
                <nav className="fm-row" aria-label={t.labelSources}>
                  <strong>{t.labelSources}</strong>
                  {v.sources.map((a) => (
                    <a key={a.id} href={route('archive', '', a)}>
                      #{a.episode} · {a.day}
                    </a>
                  ))}
                </nav>
              )}
              {e.paper && has('pdf') && (
                <a
                  className="btn"
                  href={
                    '/v1/fm/pdf?' +
                    new URLSearchParams({
                      handle: b.handle,
                      slug: b.slug,
                      stand: f.lineage,
                      ...(preview ? { preview, draft: f.id } : {}),
                    })
                  }
                >
                  PDF ↓
                </a>
              )}
              <PreviewCard frame={f} book={b} />
              {frames
                .filter((a) => a.season === f.season)
                .map((a) => (
                  <a key={a.id} href={route('cover', undefined, a)}>
                    #{a.episode} · {a.day}
                  </a>
                ))}
            </article>
          )}
          {selected === 'lineup' && <Lineup v={v} signed={signed} send={send} />}
          {['community', 'sponsors', 'market', 'board', 'manager', 'quiz'].includes(selected) && (
            <Community
              {...{
                v: { ...v, frames },
                send,
                login,
                signed,
                route,
                section: selected === 'manager' || selected === 'quiz' ? 'community' : selected,
                gameKind: selected === 'manager' || selected === 'quiz' ? selected : undefined,
                player: id,
              }}
            />
          )}
          <FlipSection {...navigation} />
          <footer className="fm-note">
            {s.game} · {s.build} · {s.day} · {s.parser} · {t.episode} {f.episode} / v{f.revision}{' '}
            {e.correction}
            <br />
            {t.squad} {s.players.length || '–'} · {t.matches} {s.matches.length || '–'} · {t.season}{' '}
            {s.tables.length || '–'} · – {t.missing}
          </footer>
        </>
      )}
      {v.locked.map((r, i) => (
        <article key={i} className="fm-card fm-stack">
          <h2>{r.section === 'book' ? t.title : t[r.section]}</h2>
          <p>{r.teaser}</p>
          <p>{r.terms}</p>
          {r.season && !r.episode && (
            <small>
              {t.labelAllIssuesForSeason} {r.season}
              {t.labelIncludingFutureIssues}
            </small>
          )}
          <Offers
            {...{ v, signed, login }}
            ids={[r.tier_id, r.pass_id, r.product_id]}
            follow={r.audience === 'follow'}
          />
        </article>
      ))}
    </main>
  );
}
function Calendar({ matches, s, route }: { matches: Match[]; s: Snapshot; route: Route }) {
  const { fm: t } = useMessages(),
    [q, set] = useReadingFilter('findMatch'),
    [competition, change] = useReadingFilter('leagueFilter'),
    [place, choose] = useReadingFilter('place'),
    [status, switchStatus] = useReadingFilter('matchState');
  const filtered = matches.filter(
    (m) =>
      (!competition || m.competition === competition) &&
      (!place || sideOf(m, s) === Number(place)) &&
      (!status || (status === 'played') === (m.homeGoals != null)) &&
      foldName([matchLabel(m), m.competition, m.day, m.stage, m.stadium].join(' ')).includes(foldName(q)),
  );
  return (
    <div className="fm-card fm-stack">
      <h2>
        {t.matches} · {s.season}
      </h2>
      <div className="fm-row">
        <input aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => set(e.target.value)} />
        <select aria-label={t.competition} value={competition} onChange={(e) => change(e.target.value)}>
          <option value="">
            {t.competition} · {t.all}
          </option>
          {[...new Set(matches.map((m) => m.competition))].map((k) => (
            <option key={k}>{k}</option>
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
          <option value="">{t.all}</option>
          <option value="played">{t.playedFM}</option>
          <option value="upcoming">{t.upcoming}</option>
        </select>
      </div>
      <small role="status">
        {filtered.length} {t.labelOf} {matches.length}
      </small>
      <MatchList matches={filtered} route={route} />
    </div>
  );
}
function Season({ frames, route }: { frames: Frame[]; route: Route }) {
  const { fm: t } = useMessages(),
    [competition, set] = useReadingFilter('leagueFilter'),
    [aggregate, toggle] = useReadingFilter('allTime');
  const total = aggregate === '1';
  const f = frames.at(-1)!,
    s = f.data;
  // Keep the last *observed* row for each competition and team, including a previous club.
  const seasons = new Map<string, Snapshot['tables'][number]>();
  const tableKey = (r: Snapshot['tables'][number]) =>
    JSON.stringify([r.competitionId ?? r.competition, r.team, r.stage]);
  for (const h of frames) for (const row of h.data.tables) seasons.set(h.season + '-' + tableKey(row), row);
  const perSeason = [Array.from(seasons.values())];
  const rows = new Map<string, Snapshot['tables'][number]>();
  for (const list of total ? perSeason.values() : [s.tables])
    for (const r of list) {
      const key = tableKey(r),
        existing = rows.get(key);
      if (!existing) rows.set(key, { ...r });
      else {
        existing.played += r.played;
        existing.points += r.points;
        for (const k of ['won', 'drawn', 'lost', 'for', 'against'] as const)
          existing[k] = existing[k] != null && r[k] != null ? existing[k]! + r[k]! : undefined;
      }
    }
  const games = [
    ...new Map(
      frames
        .filter((x) => x.season === f.season)
        .flatMap((x) => x.data.matches.map((m) => [m.id, m] as const)),
    ).values(),
  ]
    .filter((m) => !competition || m.competition === competition)
    .sort((a, b) => a.day.localeCompare(b.day));
  const rounds = Array.from(new Set(games.flatMap((g) => (g.stage ? [g.stage] : []))));
  const filtered = Array.from(rows.values())
    .filter((r) => !competition || r.competition === competition)
    .sort((a, b) => (total ? b.points - a.points : a.position - b.position));
  return (
    <section className="fm-card fm-stack">
      <h2>
        {clubName(s)} · {s.season}
      </h2>
      <Leaders frame={f} route={route} />
      <div className="fm-row">
        <select
          aria-label={t.date}
          value={f.id}
          onChange={(e) =>
            location.assign(
              route(
                'season',
                '',
                frames.find((x) => x.id === e.target.value),
              ),
            )
          }
        >
          {frames.map((x) => (
            <option key={x.id} value={x.id}>
              {x.season} · {x.day}
            </option>
          ))}
        </select>
        <select aria-label={t.competition} value={competition} onChange={(e) => set(e.target.value)}>
          <option value="">{t.all}</option>
          {[...new Set([...rows.values(), ...games, ...s.matches].map((x) => x.competition))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="fm-check">
          <input type="checkbox" checked={total} onChange={() => toggle(total ? '' : '1')} />
          {t.allTime}
        </label>
      </div>
      <Table
        caption={total ? t.labelLastSavePerSeason : s.season + ' · ' + s.day}
        head={['#', t.club, t.importLeague, t.labelP, 'S', 'U', 'N', t.goals, t.points]}
        rows={filtered.map((r, i) => [
          total ? i + 1 : r.position,
          r.name + ' ' + (r.outcome ?? ''),
          r.competition + ' ' + (r.stage ?? ''),
          r.played,
          r.won,
          r.drawn,
          r.lost,
          r.for == null || r.against == null ? '–' : r.for + ':' + r.against,
          <strong key="points">{r.points}</strong>,
        ])}
      />
      <div className="fm-row">
        {f.editorial.sections.includes('transfers') && (
          <a href={route('transfers')}>
            {t.transfers} · {s.transfers.length} →
          </a>
        )}
        {f.editorial.sections.includes('community') && <a href={route('manager')}>{t.manager} →</a>}
        {viewEnabled(f.editorial, 'datacenter') && <a href={route('datacenter')}>{t.datacenter} →</a>}
      </div>
      <CupTree games={games} route={route} />
      {rounds.length > 0 && (
        <div className="fm-bracket" tabIndex={0} role="region" aria-label={t.labelRoundsAndGroups}>
          {rounds.map((k) => (
            <section key={k}>
              <h3>{k}</h3>
              <MatchList matches={games.filter((g) => g.stage === k)} route={route} />
            </section>
          ))}
        </div>
      )}
      <Balance matches={games} s={s} route={route} />
      <MatchList matches={games.filter((m) => !m.stage)} route={route} />
    </section>
  );
}
function Journey({ frames, route }: { frames: Frame[]; route: Route }) {
  const { fm: t } = useMessages();
  const [mode, set] = useReadingFilter('byClub');
  const group = mode === '1';
  const legs = new Map<string, Frame[]>();
  let index = 0,
    previous = '';
  for (const f of frames) {
    if (!f.editorial.sections.includes('journey')) continue;
    const k = JSON.stringify([f.data.station, f.data.club, f.data.team, f.data.manager]);
    if (k !== previous) index++;
    previous = k;
    const key = group ? f.data.club : String(index);
    legs.set(key, [...(legs.get(key) ?? []), f]);
  }
  const coords = Array.from(legs.values()).flatMap((fs, i) => {
    const f = fs[0]!,
      c = f.data.clubs.find((c) => c.id === f.data.club);
    return c?.lat != null && c.lon != null ? [{ f, i, name: c.name, x: 180 + c.lon, y: 90 - c.lat }] : [];
  });
  const xs = coords.map((c) => c.x),
    ys = coords.map((c) => c.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const width = Math.min(360, Math.max(20, (right - left) * 1.4, (bottom - top) * 2.8));
  const x = Math.max(0, Math.min(360 - width, (left + right - width) / 2));
  const y = Math.max(0, Math.min(180 - width / 2, (top + bottom - width / 2) / 2));
  const scale = width / 360;
  const stops = coords.map((c, index) => {
    const repeats = coords
      .slice(0, index)
      .filter((p) => Math.hypot(p.x - c.x, p.y - c.y) < 14 * scale).length;
    return { ...c, offset: (c.x > x + width / 2 ? -1 : 1) * repeats * 15 * scale };
  });
  return (
    <section className="fm-card fm-stack">
      <CareerSummary
        frames={frames.filter((f) => f.editorial.sections.includes('journey'))}
        stations={index}
        route={route}
      />
      <label className="fm-check">
        <input type="checkbox" checked={group} onChange={() => set(group ? '' : '1')} />
        {t.labelGroupSpellsByClub}{' '}
      </label>
      {!!coords.length && (
        <svg
          viewBox={[x, y, width, width / 2].join(' ')}
          className="fm-map"
          aria-label={t.labelClubsByLocation}
          role="group"
        >
          <image href="/fm-reader/land.svg" width="360" height="180" opacity=".48" />
          <polyline
            points={coords.map((c) => c.x + ',' + c.y).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={scale * 0.8}
            strokeDasharray={scale * 3}
          />
          {stops.map((c) => (
            <a key={c.i} href={'#station-' + c.i} aria-label={c.i + 1 + ' · ' + c.name + ' · ' + c.f.day}>
              <title>{c.name + ' · ' + c.f.day}</title>
              <line
                x1={c.x}
                x2={c.x + c.offset}
                y1={c.y}
                y2={c.y}
                stroke="currentColor"
                strokeWidth={scale}
              />
              <g transform={'translate(' + (c.x + c.offset) + ' ' + c.y + ') scale(' + scale + ')'}>
                <circle r="7" stroke="var(--surface)" strokeWidth="1.2" />
                <text y="2.3" fontSize="7" textAnchor="middle" fill="var(--surface)">
                  {c.i + 1}
                </text>
              </g>
            </a>
          ))}
        </svg>
      )}
      {Array.from(legs.values()).map((fs, i) => {
        const h = fs.at(-1)!,
          c = h.data.clubs.find((c) => c.id === h.data.club);
        return (
          <article className="fm-leg" id={'station-' + i} key={i}>
            <small>
              {fs[0]!.day} – {h.day} · {h.data.manager}
            </small>
            <h2>
              {i + 1} · {c?.name}
            </h2>
            <p>{[c?.country, c?.stadium, c?.lat, c?.lon].filter((v) => v != null).join(' · ')}</p>
            <StationSeasons frames={fs} route={route} />
            <Balance
              matches={fs.flatMap((a) => a.data.matches.filter((m) => i === 0 || m.day >= fs[0]!.day))}
              s={h.data}
              route={(k, d) =>
                route(
                  k,
                  d,
                  fs.find((a) => a.data.matches.some((m) => m.id === d && m.homeGoals != null)),
                )
              }
            />
            <div className="fm-row">
              {fs.map((a) => (
                <a href={route('cover', '', a)} key={a.id}>
                  #{a.episode}
                </a>
              ))}
              {h.editorial.sections.includes('club') && (
                <a href={route('club', '', h)}>
                  {t.club} · {c?.stadium || t.stadium}
                </a>
              )}
              {h.editorial.sections.includes('season') && <a href={route('season', '', h)}>{t.labelTable}</a>}
              {h.editorial.sections.includes('transfers') && (
                <a href={route('transfers', '', h)}>{t.labelTransfers}</a>
              )}
              {h.editorial.sections.includes('honours') && (
                <a href={route('honours', '', h)}>{t.heading} →</a>
              )}
            </div>
          </article>
        );
      })}
      <Alumni frames={frames.filter((f) => f.editorial.sections.includes('journey'))} route={route} />
    </section>
  );
}
function Roster({
  frames,
  person,
  route,
}: {
  frames: Frame[];
  route: Route;
  person: (id: string) => ReactNode;
}) {
  const { fm: t } = useMessages(),
    [q, set] = useReadingFilter('findPlayer'),
    [group, choose] = useReadingFilter('teamFilter'),
    [watched, toggle] = useReadingFilter('watchlist'),
    [order, sort] = useReadingFilter('rosterOrder');
  const { marked } = usePlayerMarks();
  const s = frames.at(-1)!.data;
  const list =
    group === 'old'
      ? Array.from(
          new Map(frames.flatMap((h) => h.data.players.map((p) => [p.id, p] as const))).values(),
        ).filter((p) => !s.players.some((x) => x.id === p.id))
      : s.players;
  const players = list.filter(
    (p) =>
      (group === 'old' || !group || (group === 'loan' ? p.loan : p.group === group)) &&
      (!watched || marked.has(p.id)) &&
      foldName([p.name, p.position, p.role, p.id].join(' ')).includes(foldName(q)),
  );
  const values = new Map(
    s.stats.filter((r) => r.kind === 'league' && r.team === s.team).map((r) => [r.player, r]),
  );
  const metric = (id: string) => {
    const r = values.get(id);
    return (
      (order === 'goals'
        ? r?.goals
        : order === 'assists'
          ? r?.assists
          : order === 'rating'
            ? r?.rating
            : r?.minutes) ?? -1
    );
  };
  if (order)
    players.sort(
      (a, b) => (order === 'name' ? 0 : metric(b.id) - metric(a.id)) || a.name.localeCompare(b.name, t.intl),
    );
  const [savedIds, select] = useReadingFilter('comparePlayers');
  const selection = savedIds
    .split(',')
    .filter((id) => s.players.some((p) => p.id === id))
    .slice(0, 3);
  const compared = selection.flatMap((id) => s.players.find((p) => p.id === id) ?? []);
  const formations = new Map<string, Match>();
  for (const f of frames)
    if (f.data.club === s.club && f.data.team === s.team && f.editorial.sections.includes('matches')) {
      for (const m of f.data.matches) {
        if (
          (m.homeId === s.team || m.awayId === s.team) &&
          m.day <= f.day &&
          pitchShape(m.formation) &&
          m.events.some(
            (e) => e.type === 'start' && f.data.players.some((p) => p.id === e.player && p.team === s.team),
          )
        )
          formations.set(m.id, m);
      }
    }
  const frequency = new Map<string, number>();
  for (const m of formations.values()) frequency.set(m.formation!, 1 + (frequency.get(m.formation!) ?? 0));
  const match = [...formations.values()]
    .sort((a, b) => b.day.localeCompare(a.day))
    .find((m) =>
      m.events.some(
        (e) => e.type === 'start' && s.players.some((p) => p.id === e.player && p.team === s.team),
      ),
    );

  return (
    <section className="fm-card fm-stack">
      <div className="fm-row">
        <input value={q} aria-label={t.search} placeholder={t.search} onChange={(e) => set(e.target.value)} />
        <select aria-label={t.team} value={group} onChange={(e) => choose(e.target.value)}>
          <option value="">{t.all}</option>
          <option value="loan">{t.labelLoans}</option>
          <option value="old">{t.labelFormerPlayers}</option>
          {[...new Set(s.players.map((p) => p.group).filter(Boolean))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select aria-label={t.metric} value={order} onChange={(e) => sort(e.target.value)}>
          <option value="">{t.metric}</option>
          <option value="name">{t.player}</option>
          {(['minutes', 'rating', 'goals', 'assists'] as const).map((k) => (
            <option key={k} value={k}>
              {t[k]}
            </option>
          ))}
        </select>
        <label className="fm-check">
          <input type="checkbox" checked={!!watched} onChange={() => toggle(watched ? '' : '1')} />★{' '}
          {t.watchPlayers}
        </label>
      </div>
      <Table
        caption={s.league ?? t.squad}
        head={[
          t.compare,
          t.player,
          t.labelPos,
          t.team,
          t.labelStartingEleven,
          t.appearances,
          t.minutes,
          t.goals,
          t.assists,
          t.rating,
          t.labelStatus,
        ]}
        rows={players.map((p) => {
          const r = values.get(p.id);
          return [
            <input
              type="checkbox"
              key={p.id}
              aria-label={t.labelCompare + ' ' + p.name + ' ' + p.id}
              checked={selection.includes(p.id)}
              disabled={group === 'old' || (selection.length === 3 && !selection.includes(p.id))}
              onChange={() =>
                select(
                  (selection.includes(p.id)
                    ? selection.filter((id) => id !== p.id)
                    : [...selection, p.id]
                  ).join(','),
                )
              }
            />,
            <span className="fm-row" key={p.id}>
              <Star player={p} />
              {person(p.id)}
            </span>,
            p.position,
            p.group,
            r?.starts,
            r?.appearances,
            r?.minutes,
            r?.goals,
            r?.assists,
            r?.rating,
            p.status || p.loan || p.role,
          ];
        })}
      />
      {!!compared.length && (
        <Table
          caption={t.labelPlayerComparison}
          head={[t.labelAttribute, ...compared.map((p) => p.name)]}
          rows={[
            [t.labelPosition, ...compared.map((p) => p.position)],
            [t.role, ...compared.map((p) => p.role)],
            [t.contract, ...compared.map((p) => p.contract)],
            ...[...new Set(compared.flatMap((p) => Object.keys(p.attributes ?? {})))].map((k) => [
              k,
              ...compared.map((p) => value(p.attributes?.[k], t.intl)),
            ]),
          ]}
        />
      )}
      {frequency.size > 0 && (
        <Table
          caption={t.shapes}
          head={[t.team, t.matches]}
          rows={[...frequency].sort((a, b) => b[1] - a[1])}
        />
      )}
      {match && (
        <Pitch
          players={match.events
            .filter((x) => x.type === 'start')
            .flatMap((x) => s.players.find((p) => p.id === x.player && p.team === s.team) ?? [])}
          formation={match.formation}
          onPick={(id) => location.assign(route('profiles', id))}
        />
      )}
    </section>
  );
}
function Profile({
  frames,
  id,
  route,
  sponsors,
  community,
}: {
  frames: Frame[];
  id: string;
  route: Route;
  sponsors: boolean;
  community: boolean;
}) {
  const { fm: t } = useMessages();
  const history = frames.flatMap((f) => {
    const p = f.data.players.find((x) => x.id === id);
    return p ? [{ p, f, r: league(f.data, id) }] : [];
  });
  const last = history.at(-1);
  if (!last) return <p>{t.missing}</p>;
  const { p, f } = last;
  const intervals = managerIntervals(frames, id);
  const age = p.born
    ? Number(f.day.slice(0, 4)) - Number(p.born.slice(0, 4)) - Number(f.day.slice(5) < p.born.slice(5))
    : undefined;
  const stats = new Map<string, Snapshot['stats'][number]>();
  for (const h of history)
    for (const r of h.f.data.stats.filter((r) => r.player === id && r.kind === 'league'))
      stats.set(h.f.season + '-' + r.team, r);
  const games = new Map(
    history.flatMap((h) =>
      h.f.data.matches.flatMap((m) =>
        m.events.some((e) => e.player === id) || m.performances.some((e) => e.player === id)
          ? [[m.id, { m, f: h.f }] as const]
          : [],
      ),
    ),
  );
  return (
    <div className="fm-stack">
      <article className="fm-hero fm-profile">
        <div>
          <small>
            {p.position} · #{p.id} · {f.day}
          </small>
          <div className="fm-row">
            <h2>{p.name}</h2>
            <Star player={p} />
          </div>
          <p>
            {[
              p.role,
              p.nation,
              p.born,
              age != null ? age + ' ' + t.labelYearsOld : null,
              p.height && p.height + ' cm',
              p.status,
              p.loan,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="fm-row">
            {sponsors && (
              <a className="btn" href={route('sponsors', id)}>
                {t.sponsor} →
              </a>
            )}
            {community && (
              <a className="btn" href={route('community', id)}>
                {t.scouts} →
              </a>
            )}
          </div>
        </div>
      </article>
      <section className="fm-card fm-stack">
        <h2>
          {t.evolution} · {f.day}
        </h2>
        <Facts
          items={[
            [t.minutes, last.r?.minutes],
            [t.goals, last.r?.goals],
            [t.assists, last.r?.assists],
            [t.contract, p.contract],
            [t.marketValue, p.value],
            [t.wages, p.wage],
          ]}
        />
        <Progress history={history} route={route} id={id} />
        {intervals.length > 0 && (
          <Table
            caption={t.intervals}
            head={[t.date, t.trainer, t.club, t.minutes, t.goals, t.assists]}
            rows={intervals.map(({ start, end, minutes, goals, assists }) => [
              <a key={end.id} href={route('profiles', id, end)}>
                {start.day} – {end.day}
              </a>,
              end.data.manager,
              clubName(end.data),
              minutes,
              goals,
              assists,
            ])}
          />
        )}
        <Table
          caption={t.labelLeagueFiguresByManager}
          head={[t.date, t.trainer, t.club, t.minutes, t.goals, t.assists, t.rating]}
          rows={history.map((h) => [
            <a key={h.f.id} href={route('profiles', id, h.f)}>
              {h.f.day}
            </a>,
            h.f.data.manager,
            clubName(h.f.data),
            h.r?.minutes,
            h.r?.goals,
            h.r?.assists,
            h.r?.rating,
          ])}
        />
        <Table
          caption={t.labelCareerLatestLeagueFiguresPer}
          head={[t.season, t.appearances, t.minutes, t.goals, t.assists]}
          rows={[...stats].map(([k, r]) => [k, r.appearances, r.minutes, r.goals, r.assists])}
        />
        {f.data.history.some((r) => r.player === id) && (
          <>
            <Table
              caption={t.labelLeagueRecordsFromTheSave}
              head={[t.season, t.team, t.appearances, t.minutes, t.goals, t.assists]}
              rows={f.data.history
                .filter((r) => r.player === id && r.kind === 'league')
                .map((r) => [r.year, r.team, r.appearances, r.minutes, r.goals, r.assists])}
            />
            <small>{t.labelSomeZerosInImportedCareers} </small>
          </>
        )}
        <div className="fm-grid">
          {Object.entries(p.attributes ?? {}).map(([k, n]) => (
            <label key={k}>
              {k} · {n}
              <meter min={0} max={20} value={n ?? 0} />
            </label>
          ))}
        </div>
        {p.quote && <blockquote>{p.quote}</blockquote>}
        <URLLink href={p.clip}>Clip</URLLink>
        <p>{p.awards?.join(' · ')}</p>
      </section>
      <section className="fm-card fm-stack">
        <h2>{t.firstSeen}</h2>
        {milestones(frames, id).map((m) => (
          <a
            key={m.kind}
            href={route(
              'profiles',
              id,
              frames.find((f) => f.id === m.frame),
            )}
          >
            {m.day} · {eventName(m.kind, t)} ↗
          </a>
        ))}
        {Array.from(games.values()).map(({ m, f }) => (
          <a className="fm-line" key={m.id} href={route('matches', m.id, f)}>
            {m.day} · {matchLabel(m)} →
          </a>
        ))}
      </section>
    </div>
  );
}
function Compare({ v, route }: { v: Magazine; route: Route }) {
  const { fm: t } = useMessages();
  const to = v.frames.at(-1)!;
  const issues = v.archive.filter((x) => x.id !== to.id);
  const from =
    v.comparison ?? v.frames.find((x) => x.id !== to.id && x.editorial.sections.includes('archive'));
  const pick = (
    <select
      aria-label={t.previous}
      value={from?.lineage ?? ''}
      onChange={(e) => {
        const url = new URL(location.href);
        url.searchParams.set('vs', e.target.value);
        location.assign(url);
      }}
    >
      <option disabled value="">
        {t.select}
      </option>
      {issues.map((a) => (
        <option key={a.id} value={a.lineage}>
          #{a.episode} · {a.day} · {a.season}
        </option>
      ))}
    </select>
  );
  if (!from)
    return (
      <section className="fm-stack">
        <h3>
          {t.labelCompareWithEpisode} {to.episode}
        </h3>
        {pick}
      </section>
    );
  const delta = changes(from.data, to.data);
  const rosters = [from, to].every((f) =>
    f.editorial.sections.some((k) => k === 'profiles' || k === 'squad'),
  );
  const matches = [from, to].every((f) => f.editorial.sections.includes('matches'));
  return (
    <section className="fm-stack">
      <h3>
        {t.labelCompareWithEpisode} {to.episode}
      </h3>
      {pick}
      <Facts
        items={[
          [t.labelNewPlayers, rosters ? delta.added : '–'],
          [t.labelNoLongerListed, rosters ? delta.missing : '–'],
          [t.labelMoreMatches, matches ? delta.matches : '–'],
        ]}
      />
      <a href={route('cover', '', from)}>{t.labelEarlierIssue}</a>
    </section>
  );
}

type History = { f: Frame; r: ReturnType<typeof league> }[];
function Progress({ history, route, id }: { history: History; route: Route; id: string }) {
  const { fm: t } = useMessages();
  const [metric, setMetric] = useState<'minutes' | 'goals' | 'assists' | 'appearances'>('minutes');
  const [first, setFirst] = useState(history[0]!.f.id),
    [second, setSecond] = useState(history.at(-1)!.f.id);
  if (history.length < 2) return null;
  const max = Math.max(...history.map((h) => h.r?.[metric] ?? 0), 1);
  const a = history.find((h) => h.f.id === first),
    b = history.find((h) => h.f.id === second);
  return (
    <section className="fm-stack">
      <div className="fm-row">
        <select
          aria-label={t.metric}
          value={metric}
          onChange={(e) => setMetric(e.target.value as typeof metric)}
        >
          {(['minutes', 'appearances', 'goals', 'assists'] as const).map((k) => (
            <option key={k} value={k}>
              {t[k]}
            </option>
          ))}
        </select>
        {[first, second].map((x, i) => (
          <select
            key={i}
            value={x}
            aria-label={t.labelCutoffDate + ' ' + (i + 1)}
            onChange={(e) => (i ? setSecond : setFirst)(e.target.value)}
          >
            {history.map((h) => (
              <option key={h.f.id} value={h.f.id}>
                {h.f.day} · #{h.f.episode}
              </option>
            ))}
          </select>
        ))}
      </div>
      <strong>
        {t[metric]} · {value(a?.r?.[metric], t.intl)} → {value(b?.r?.[metric], t.intl)}
      </strong>
      <div className="fm-bars">
        {history.map(({ f, r }) => (
          <div key={f.id}>
            <a href={route('profiles', id, f)}>{f.day}</a>
            {r?.[metric] != null ? (
              <meter aria-label={f.day + ' · ' + t[metric]} min={0} max={max} value={r[metric]} />
            ) : (
              <span />
            )}
            <strong>{value(r?.[metric], t.intl)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function Balance({ matches, s, route }: { matches: Match[]; s: Snapshot; route: Route }) {
  const { fm: t } = useMessages();
  const games = [
    ...new Map(
      matches.filter((m) => m.homeGoals != null && sideOf(m, s) != null).map((m) => [m.id, m]),
    ).values(),
  ].sort((a, b) => a.day.localeCompare(b.day));
  if (!games.length) return null;
  const diff = (m: Match) => (m.homeGoals! - m.awayGoals!) * (sideOf(m, s) === 0 ? 1 : -1);
  let streak = 0,
    best = 0;
  for (const g of games) {
    streak = diff(g) >= 0 ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  const wins = games.filter((g) => diff(g) > 0).length,
    losses = games.filter((g) => diff(g) < 0).length;
  const win = games.toSorted((a, b) => diff(b) - diff(a))[0]!;
  return (
    <div className="fm-inset">
      <p>
        {t.labelRecordedMatches} {games.length} · {t.labelWins.replace(' ·', '')} {wins} ·{' '}
        {t.labelDraws.replace(' ·', '')} {games.length - wins - losses} · {t.labelLosses} {losses}
      </p>
      <p>
        {t.labelLongestUnbeatenRun} {best}
      </p>
      {diff(win) > 0 && (
        <a href={route('matches', win.id)}>
          {t.labelBiggestWin} {matchLabel(win)} →
        </a>
      )}
    </div>
  );
}

function WorldHistory({ frames, route }: { frames: Frame[]; route: Route }) {
  const { fm: t } = useMessages();
  const [team, setTeam] = useState('');
  type Row = Snapshot['tables'][number];
  const tables = new Map<string, { f: Frame; row: Row }>();
  const scorers = new Map<string, { f: Frame; id: string; goals: number; team: string }>();
  const titles = new Map<string, { f: Frame; title: string }>();
  for (const f of frames) {
    if (!f.editorial.sections.includes('world')) continue;
    for (const row of f.data.tables)
      tables.set(JSON.stringify([f.season, row.competitionId ?? row.competition, row.stage, row.team]), {
        f,
        row,
      });
    for (const r of f.data.stats) {
      if (r.kind !== 'league' || r.goals == null) continue;
      const k = JSON.stringify([f.season, r.team, r.player]);
      scorers.set(k, { f, id: r.player, goals: r.goals, team: r.team });
    }
    for (const h of f.data.honours)
      if (h.kind === 'title')
        titles.set(JSON.stringify([f.season, h.title, h.player, h.match]), { f, title: h.title });
  }
  const options = new Map([...tables.values()].map(({ row }) => [row.team, row.name]));
  const ranking = [...tables.values()]
    .filter(({ row }) => !team || row.team === team)
    .sort(
      (a, b) =>
        b.f.season.localeCompare(a.f.season) ||
        a.row.competition.localeCompare(b.row.competition) ||
        (a.row.stage ?? '').localeCompare(b.row.stage ?? '') ||
        a.row.position - b.row.position,
    );
  const leaders = new Map<string, typeof scorers extends Map<string, infer T> ? T[] : never>();
  for (const x of scorers.values()) {
    if (x.goals === 0 || (team && x.team !== team)) continue;
    const group = leaders.get(x.f.season);
    if (!group || group[0]!.goals < x.goals) leaders.set(x.f.season, [x]);
    else if (group[0]!.goals === x.goals) group.push(x);
  }
  if (!ranking.length && !options.size && !titles.size && !leaders.size) return null;
  return (
    <div className="fm-stack">
      {!!options.size && (
        <label className="fm-field">
          <span>{t.team}</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">{t.all}</option>
            {[...options].map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!ranking.length && (
        <Table
          caption={t.compare + ' · ' + t.labelLastSavePerSeason}
          head={[t.season, t.competition, '#', t.team, t.labelP, t.goals, t.points, t.date]}
          rows={ranking.map(({ row, f }) => [
            f.season,
            [row.competition, row.stage].filter(Boolean).join(' · '),
            row.position,
            row.name,
            row.played,
            row.for,
            row.points,
            <a key={f.id} href={route('season', '', f)}>
              {f.day} ↗
            </a>,
          ])}
        />
      )}
      {!!leaders.size && (
        <Table
          caption={t.labelTopScorersLeague + ' · ' + t.season}
          head={[t.season, t.player, t.team, t.goals, t.date]}
          rows={[...leaders.values()].flat().map(({ f, id, goals, team }) => [
            f.season,
            f.data.players.find((p) => p.id === id)?.name ?? '–',
            f.data.tables.find((r) => r.team === team)?.name ?? team,
            goals,
            <a key={f.id} href={route('profiles', id, f)}>
              {f.day} ↗
            </a>,
          ])}
        />
      )}
      {!!titles.size && (
        <article>
          <h3>{t.heading}</h3>
          {[...titles].map(([key, { f, title }]) => (
            <a key={key} className="fm-line" href={route('honours', '', f)}>
              <span>
                {f.season} · {title}
              </span>
              <span>#{f.episode} ↗</span>
            </a>
          ))}
        </article>
      )}
    </div>
  );
}

function CupTree({ games, route }: { games: Match[]; route: Route }) {
  const { fm: t } = useMessages();
  const { roots, parents, earlier, later } = cupTree(games);
  if (!roots.length) return null;
  const branch = (m: Match): ReactNode => {
    const before = parents.get(m.id);
    return (
      <li key={m.id}>
        {before && <ul>{before.map(branch)}</ul>}
        {earlier.get(m.id)?.map((g) => (
          <a key={g.id} href={'#cup-' + g.id}>
            ← {t.earlierRounds} · {g.day} · {g.home} – {g.away}
          </a>
        ))}
        <a href={route('matches', m.id)}>
          <small>
            {m.stage} · {m.day}
          </small>
          <span>
            {m.home}
            <b>{m.homeGoals ?? '–'}</b>
          </span>
          <span>
            {m.away}
            <b>{m.awayGoals ?? '–'}</b>
          </span>
        </a>
      </li>
    );
  };
  return (
    <div className="fm-cup" role="region" tabIndex={0} aria-label={t.cupTree}>
      {roots.map((root) => (
        <section key={root.id} id={'cup-' + root.id} tabIndex={-1}>
          <h3>
            {t.cupTree} · {root.competition}
          </h3>
          <ul>{branch(root)}</ul>
          {later.has(root.id) && <a href={'#cup-' + later.get(root.id)}>{t.laterRounds} →</a>}
        </section>
      ))}
    </div>
  );
}
