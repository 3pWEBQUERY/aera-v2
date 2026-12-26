import { useState } from 'react';
import { facilityFields } from '@aera/core/fm';
import type { Frame, Player } from '@aera/core/fm';
import { mediaPath } from '@/lib/images';
import { distinctions, foldName, recordOf, results, travel, type Route } from '@/lib/fm-analysis';
import { grounds, playerDirectory, spells } from '@/lib/fm-programme';
import { useMessages } from '../i18n';
import { Star, usePlayerMarks } from './navigation';
import { Face, GroundPhoto, MatchPhoto, PhotoFrame, useGround, useClubArt } from './photography';
import { clubName } from './common';
import { useReadingFilter } from './reading';

type Props = { frames: Frame[]; route: Route };
function profile(f: Frame, id: string, route: Route) {
  return f.editorial.sections.includes('profiles')
    ? route('profiles', id, f)
    : route('squad', '', f) + '&findPlayer=' + encodeURIComponent(id);
}
export function PlayerCard({
  p,
  f,
  route,
  summary,
}: {
  p: Player;
  f: Frame;
  route: Route;
  summary?: string;
}) {
  return (
    <article className="fm-sticker">
      <a href={profile(f, p.id, route)}>
        <Face player={p} frame={f} />
        <div>
          <small>{[p.position, '#' + p.id].filter(Boolean).join(' · ')}</small>
          <strong>{p.name}</strong>
          {summary && <span>{summary}</span>}
        </div>
      </a>
      <Star player={p} />
    </article>
  );
}
export function StickerSheet({ players, f, route }: { players: Player[]; f: Frame; route: Route }) {
  const [max, more] = useState(24);
  return (
    <>
      <div className="fm-stickers">
        {players.slice(0, max).map((p) => (
          <PlayerCard key={p.id} p={p} f={f} route={route} summary={p.nation || p.group} />
        ))}
      </div>
      {players.length > max && (
        <button className="btn" onClick={() => more(max + 24)}>
          + {Math.min(24, players.length - max)}
        </button>
      )}
    </>
  );
}
export function Favourites({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const picks = new Map<string, { p: Player; f: Frame }>();
  for (const f of frames) {
    if (
      !f.editorial.sections.includes('journey') ||
      !f.editorial.sections.some((k) => k === 'profiles' || k === 'squad')
    )
      continue;
    const chosen = [
      ...(f.editorial.favourites ?? []),
      ...f.data.honours.filter((h) => h.kind === 'legend' || h.kind === 'award').map((h) => h.player),
    ];
    for (const id of chosen) {
      const p = f.data.players.find((p) => p.id === id);
      if (p) picks.set(p.id, { p, f });
    }
  }
  return picks.size ? (
    <section className="fm-stack">
      <h3>{t.picks}</h3>
      <div className="fm-stickers">
        {[...picks.values()].slice(-8).map(({ p, f }) => (
          <PlayerCard p={p} f={f} route={route} key={p.id} />
        ))}
      </div>
    </section>
  ) : null;
}
export function PlayerIndex({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const [term, search] = useReadingFilter('findPlayer'),
    [station, select] = useReadingFilter('spell'),
    [role, position] = useReadingFilter('roleFM'),
    [only, mark] = useReadingFilter('watchlist');
  const [max, more] = useState(36);
  const { marked } = usePlayerMarks();
  const groups = spells(frames);
  const selected = groups[Number(station) - 1];
  const all = playerDirectory(selected ? [selected] : groups);
  const filtered = all.filter(
    (r) =>
      (!only || marked.has(r.player.id)) &&
      (!role || r.player.position === role) &&
      (station !== 'many' || r.spells.size > 1) &&
      foldName(
        [r.player.name, r.player.id, r.player.nation, r.player.position, r.player.group].join(' '),
      ).includes(foldName(term)),
  );
  return (
    <section className="fm-card fm-stack">
      <h2>{t.playerIndex}</h2>
      <div className="fm-controls">
        <label>
          {t.search}
          <input type="search" value={term} onChange={(e) => search(e.target.value)} />
        </label>
        <label>
          {t.stationFM}
          <select
            value={station}
            onChange={(e) => {
              select(e.target.value);
              position('');
            }}
          >
            <option value="">{t.all}</option>
            <option value="many">{t.multiFM}</option>
            {groups.map((g, i) => (
              <option key={i} value={i + 1}>
                {i + 1} · {clubName(g[0]!.data)} · {g[0]!.season}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.labelPosition}
          <select value={role} onChange={(e) => position(e.target.value)}>
            <option value="">{t.all}</option>
            {[...new Set(all.map((r) => r.player.position))]
              .filter(Boolean)
              .sort()
              .map((p) => (
                <option key={p}>{p}</option>
              ))}
          </select>
        </label>
        <label className="fm-check">
          <input type="checkbox" checked={!!only} onChange={(e) => mark(e.target.checked ? '1' : '')} />★{' '}
          {t.watchPlayers}
        </label>
      </div>
      <small role="status">
        {filtered.length} {t.labelOf} {all.length} · {t.importLeague}
      </small>
      {!filtered.length && <p>{t.noResults}</p>}
      <div className="fm-stickers">
        {filtered
          .slice(0, max)
          .map(({ player: p, frame: f, spells: st, appearances, goals, first, last }) => (
            <PlayerCard
              key={p.id}
              p={p}
              f={f}
              route={route}
              summary={[
                [...new Set([first.slice(0, 4), last.slice(0, 4)])].join('–'),
                clubName(f.data),
                st.size > 1 ? st.size + ' ' + t.stationCount : null,
                appearances != null ? t.appearances + ' ' + appearances : null,
                goals != null ? t.goals + ' ' + goals : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
      </div>
      {filtered.length > max && (
        <button className="btn" onClick={() => more(max + 36)}>
          + {Math.min(filtered.length - max, 36)}
        </button>
      )}
    </section>
  );
}
export function VenueList({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const [term, search] = useReadingFilter('findMatch'),
    [video, toggle] = useReadingFilter('videoOnly');
  const list = grounds(frames, !!video).filter((row) =>
    foldName(row.stadium + ' ' + row.home).includes(foldName(term)),
  );
  return (
    <section className="fm-stack fm-venues">
      <div className="fm-line">
        <h2>
          {t.placesFM} · {list.length}
        </h2>
        <div className="fm-row">
          <input
            type="search"
            placeholder={t.stadium}
            aria-label={t.stadium}
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <label className="fm-check">
            <input type="checkbox" checked={!!video} onChange={(e) => toggle(e.target.checked ? '1' : '')} />
            {t.matchVideo}
          </label>
        </div>
      </div>
      {list.length === 0 && <p>{t.noResults}</p>}
      {list.map(({ stadium, home, games }) => {
        const r = recordOf(games);
        const last =
          games.findLast(({ f, m }) =>
            f.editorial.venues?.some((v) => v.home === m.home && v.stadium === m.stadium),
          ) ?? games.at(-1)!;
        return (
          <details className="fm-venue" key={JSON.stringify([stadium, home, games[0]?.m.homeId])}>
            <summary>
              <MatchPhoto f={last.f} match={last.m} thumb />
              <span className="fm-location-name">
                <strong>{stadium}</strong>
                <span>{home}</span>
              </span>
              <span className="fm-location-score">
                <span>
                  {t.labelRecordedMatches} {r.count}
                </span>
                <span>
                  {r.wins} / {r.draws} / {r.losses} · {r.scored}:{r.conceded}
                </span>
              </span>
            </summary>
            <MatchPhoto f={last.f} match={last.m} link={route('club', '', last.f)} />
            <p>
              {t.labelWins} {r.wins} · {t.labelDraws} {r.draws} · {t.labelLosses} · {r.losses}
            </p>
            {games.map(({ m, f }) => (
              <div className="fm-line" key={f.season + m.id}>
                <a href={route('matches', m.id, f)}>
                  {m.day} · {m.home} {m.homeGoals} : {m.awayGoals} {m.away}
                </a>
                {m.video && (
                  <a href={m.video} target="_blank" rel="noreferrer">
                    Video ↗
                  </a>
                )}
              </div>
            ))}
          </details>
        );
      })}
    </section>
  );
}
export function GroundGuide({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const f = frames.at(-1)!;
  const { g, c, capacity, image } = useGround(f);
  const crest = useClubArt(f);
  const fields = [
    [t.club, c?.name],
    [t.cityFM, [g?.city, c?.country].filter(Boolean).join(' · ')],
    [t.capacity, capacity?.toLocaleString(t.intl)],
    [t.opened, g?.opened],
    [t.surfaceFM, g?.surface],
    [t.trainer, f.data.manager],
    [t.importLeague, f.data.league],
  ];
  const previous = frames.filter((x) => x.data.club === f.data.club && x.editorial.sections.includes('club'));
  const milestones = previous.filter((h, i) => {
    const info = (frame: Frame) =>
      JSON.stringify([frame.editorial.ground, frame.data.clubs.find((v) => v.id === frame.data.club)]);
    return i === 0 || info(h) !== info(previous[i - 1]!);
  });
  return (
    <div className="fm-stack">
      <section className="fm-card fm-stack">
        <div className="fm-line">
          <div className="fm-row">
            {crest && <img width={68} {...crest} />}
            <div>
              <small>
                {t.groundGuide} · {f.day}
              </small>
              <h2>{c?.name || clubName(f.data)}</h2>
            </div>
          </div>
          {f.editorial.sections.includes('journey') && <a href={route('atlas')}>{t.atlas} →</a>}
        </div>
        <GroundPhoto f={f} />
        {!image && <h3>{c?.stadium || t.stadium}</h3>}
        <dl className="fm-facts">
          {fields.map(([k, v]) =>
            v ? (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
        {g?.stationStory && <p className="fm-lede">{g.stationStory}</p>}
        {!c && !g && <p>{t.missing}</p>}
      </section>
      {g && facilityFields.some((k) => g[k] != null) && (
        <section className="fm-card fm-stack">
          <h2>{t.upgrades}</h2>
          {facilityFields.map(
            (k) =>
              g[k] != null && (
                <details key={k} className="fm-level">
                  <summary>
                    {t[k]} · {g[k]} / 10{' '}
                    <span className="fm-blocks" aria-hidden="true">
                      {Array.from({ length: 10 }, (_, i) => (
                        <i key={i} data-built={i < g[k]!} />
                      ))}
                    </span>
                  </summary>
                  <div className="fm-row">
                    {previous
                      .filter((h) => h.editorial.ground?.[k] != null || h.id === f.id)
                      .map((h) => (
                        <a key={h.id} href={route('club', '', h)}>
                          {h.day} · {h.editorial.ground?.[k] ?? g[k]}/10
                        </a>
                      ))}
                  </div>
                  <p>
                    {k === 'trainingLevel'
                      ? g.training || c?.facilities
                      : k === 'reputationFM'
                        ? g.stationStory
                        : c?.youth}
                  </p>
                </details>
              ),
          )}
        </section>
      )}
      <ClubFinances frames={previous} route={route} />
      <div className="fm-club-pages">
        {(
          [
            [t.labelFacilities, c?.facilities],
            [t.trainingFM, g?.training],
            [t.labelAcademy, c?.youth],
            [t.staff, c?.staff],
            [t.labelSeasonGoals, c?.goals],
            [t.coachAwards, g?.coachAwards],
            [t.residence, g?.residence],
          ] as const
        ).map(([title, body], i) =>
          body || (i === 1 && g?.trainingPhoto) ? (
            <article key={title} className="fm-card fm-stack">
              <small>
                {String(i + 1).padStart(2, '0')} / {f.season}
              </small>
              <h3>{title}</h3>
              {i === 1 && g?.trainingPhoto && (
                <PhotoFrame photo={{ name: title, src: mediaPath(g.trainingPhoto) }}>
                  <img className="fm-campus" loading="lazy" alt={title} src={mediaPath(g.trainingPhoto)} />
                </PhotoFrame>
              )}
              {i === 3 && body ? (
                <ul className="fm-staff">
                  {body
                    .split('\n')
                    .filter((s) => s.trim())
                    .map((line, n) => {
                      const [person, ...role] = line.split(' · ');
                      return (
                        <li key={n}>
                          <strong>{person}</strong>
                          <span>{role.join(' · ')}</span>
                        </li>
                      );
                    })}
                </ul>
              ) : (
                <p>{body}</p>
              )}
            </article>
          ) : null,
        )}
      </div>
      {milestones.length > 1 && (
        <section className="fm-card fm-stack">
          <h3>
            {t.club} · {t.development}
          </h3>
          {milestones.toReversed().map((h) => (
            <a className="fm-line" key={h.id} href={route('club', '', h)}>
              {h.day} · {h.data.clubs.find((v) => v.id === h.data.club)?.stadium} · #{h.episode} ↗
            </a>
          ))}
        </section>
      )}
      {grounds(frames).length > 0 && (
        <div className="fm-card">
          <VenueList frames={frames.filter((h) => h.data.club === f.data.club)} route={route} />
        </div>
      )}
    </div>
  );
}
export function StationMap({
  legs,
  zoom = 1,
  focus = '',
  route,
}: {
  legs: Frame[][];
  zoom?: number;
  focus?: string;
  route?: Route;
}) {
  const { fm: t } = useMessages();
  const coords = legs.flatMap((fs, i) => {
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
  const point = coords.find((c) => String(c.i + 1) === focus);
  const area = width / zoom,
    scale = area / 360;
  const viewX = Math.min(360 - area, Math.max(0, (point?.x ?? x + width / 2) - area / 2));
  const viewY = Math.min(180 - area / 2, Math.max(0, (point?.y ?? y + width / 4) - area / 4));
  const stops = coords.map((c, index) => {
    const repeats = coords
      .slice(0, index)
      .filter((p) => Math.hypot(p.x - c.x, p.y - c.y) < 14 * scale).length;
    return { ...c, offset: (c.x > x + width / 2 ? -1 : 1) * repeats * 15 * scale };
  });
  return (
    <>
      {' '}
      {!!coords.length && (
        <svg
          viewBox={[viewX, viewY, area, area / 2].join(' ')}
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
            <a
              key={c.i}
              href={route ? route('atlas') + '#station-' + c.i : '#station-' + c.i}
              aria-label={c.i + 1 + ' · ' + c.name + ' · ' + c.f.day}
            >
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
    </>
  );
}
export function Yearbook({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const groups = spells(frames);
  const honours = distinctions(frames);
  const trophies = honours.filter(({ h }) => h.kind === 'title');
  const games = results(frames);
  const finals = honours.filter(({ h }) => h.kind === 'final');
  const matchKey = (season: string, id: string) => JSON.stringify([season, id]);
  const played = new Map(games.map((game) => [matchKey(game.f.season, game.m.id), game]));
  const linked = new Set(finals.map(({ f, h }) => h.match && matchKey(f.season, h.match)));
  const deciders = [
    ...finals,
    ...trophies.filter(
      ({ f, h }) =>
        h.match && played.has(matchKey(f.season, h.match)) && !linked.has(matchKey(f.season, h.match)),
    ),
  ].sort((a, b) => a.f.day.localeCompare(b.f.day));
  const [view, set] = useReadingFilter('volume');
  const links = ['yearbook', 'finalsFM', 'archive', 'picks', 'coachBook', 'finalWord'] as const;
  const page = links.find((v) => v === view) ?? 'yearbook';
  const last = frames.at(-1)!;
  const archive = frames.filter((f) => f.editorial.sections.includes('archive'));
  const km = travel(frames);
  const after = frames.findLast((f) => f.editorial.sections.includes('journey') && f.editorial.afterword);
  const clubs = new Map<string, typeof trophies>();
  for (const entry of trophies) {
    const name = clubName(entry.f.data);
    const bucket = clubs.get(name) ?? [];
    bucket.push(entry);
    clubs.set(name, bucket);
  }
  return (
    <section className="fm-stack fm-card">
      <header className="fm-line">
        <h2>
          {t.yearbook} · {last.data.manager || clubName(last.data)}
        </h2>
        <small>
          {frames[0]!.day} — {last.day}
        </small>
      </header>
      <div className="fm-row">
        {links.map((key) => (
          <button
            type="button"
            key={key}
            className="btn small"
            aria-pressed={page === key}
            onClick={() => set(key)}
          >
            {t[key]}
          </button>
        ))}
      </div>
      {page === 'yearbook' && (
        <>
          <h3>
            {t.honoursAlbum} · {trophies.length}
          </h3>
          {clubs.size === 0 && <p>{t.missing}</p>}
          {[...clubs].map(([name, items]) => (
            <section key={name} className="fm-stack">
              <h3>{name}</h3>
              <div className="fm-stickers">
                {items.map(({ f, h }, i) => (
                  <a key={f.id + '-' + i} className="fm-medal" href={route('honours', '', f)}>
                    <small>
                      № {String(i + 1).padStart(2, '0')} · {f.season}
                    </small>
                    <svg viewBox="0 0 64 64" aria-hidden="true">
                      <path
                        d="M16 7H48V19C48 42 16 42 16 19ZM32 36V48M21 54H43M16 12H6Q6 30 20 30M48 12H58Q58 30 44 30"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                    </svg>
                    <strong>{h.title}</strong>
                    <small>#{f.episode} ↗</small>
                  </a>
                ))}
              </div>
            </section>
          ))}
          {groups.map((g, i) => {
            const seasons = [...new Set(g.map((h) => h.season))];
            return (
              <article key={i} className="fm-stack">
                <h3>
                  {i + 1} · {clubName(g[0]!.data)}
                </h3>
                {seasons.map((s) => {
                  const season = g.filter((h) => h.season === s),
                    f = season.at(-1)!,
                    r = recordOf(results(season));
                  return (
                    <div key={s} className="fm-line">
                      <a href={route(f.editorial.sections.includes('season') ? 'season' : 'journey', '', f)}>
                        {s} ↗
                      </a>
                      <span>
                        {r.count
                          ? r.wins + ' / ' + r.draws + ' / ' + r.losses + ' · ' + r.scored + ':' + r.conceded
                          : '–'}
                      </span>
                      <span>
                        {t.heading} · {distinctions(season).filter(({ h }) => h.kind === 'title').length}
                      </span>
                    </div>
                  );
                })}
              </article>
            );
          })}
        </>
      )}
      {page === 'finalsFM' && (
        <>
          {!deciders.length && <p>{t.missing}</p>}
          {deciders.toReversed().map(({ f, h }, i) => {
            const game = h.match ? played.get(matchKey(f.season, h.match)) : undefined;
            return (
              <article key={i} className="fm-inset fm-stack">
                <h3>
                  {f.season} · {h.title}
                </h3>
                {game && (
                  <>
                    <small>
                      {game.m.day} · {game.m.competition} · {game.m.stage}
                    </small>
                    <MatchPhoto match={game.m} f={game.f} />
                  </>
                )}
                {h.story && <p>{h.story}</p>}
                {game && (
                  <a href={route('matches', game.m.id, game.f)}>
                    {game.m.home} {game.m.homeGoals} : {game.m.awayGoals} {game.m.away}
                  </a>
                )}
                {h.video && (
                  <a href={h.video} rel="noreferrer" target="_blank">
                    Video ↗
                  </a>
                )}
              </article>
            );
          })}
        </>
      )}
      {page === 'archive' && (
        <>
          {!archive.length && <p>{t.missing}</p>}
          {archive.map((f) => (
            <div key={f.id} className="fm-line">
              <a href={route('archive', '', f)}>
                #{f.episode} · {f.day} · {f.editorial.headline || f.season}
              </a>
              {f.editorial.video && (
                <a href={f.editorial.video} rel="noreferrer" target="_blank">
                  Video ↗
                </a>
              )}
            </div>
          ))}
        </>
      )}
      {page === 'picks' &&
        groups.map((g, i) => (
          <div key={i} className="fm-stack">
            <h3>
              {clubName(g[0]!.data)} · {g[0]!.season}
            </h3>
            <Favourites frames={g} route={route} />
            <a href={route('playerIndex') + '&spell=' + (i + 1)}>{t.playerIndex} →</a>
          </div>
        ))}
      {page === 'coachBook' &&
        groups.map((g, i) => {
          const f = g.at(-1)!,
            r = recordOf(results(g));
          return (
            <div key={i} className="fm-inset fm-stack">
              <h3>
                {f.data.manager} · {clubName(f.data)}
              </h3>
              <p>
                {g[0]!.day} — {f.day} · {t.labelRecordedMatches} {r.count} ·{' '}
                {r.ppg?.toLocaleString(t.intl, { maximumFractionDigits: 2 }) ?? '–'} {t.perGame}
              </p>
              {f.editorial.ground?.residence && (
                <p>
                  {t.residence} · {f.editorial.ground.residence}
                </p>
              )}
              {f.editorial.ground?.coachAwards && (
                <p>
                  {t.coachAwards} · {f.editorial.ground.coachAwards}
                </p>
              )}
            </div>
          );
        })}
      {page === 'finalWord' && (
        <>
          <GroundPhoto f={last} />
          <div className="fm-afterword">
            <h3>{t.finalWord}</h3>
            <p className="fm-lede">
              {after?.editorial.afterword?.split(/(@\[[a-zA-Z0-9._-]{1,64}\])/).map((part, index) => {
                if (!part.startsWith('@[')) return part;
                const id = part.slice(2, -1);
                const src = frames.findLast(
                  (h) => h.day <= after.day && h.data.players.some((p) => p.id === id),
                );
                const player = src?.data.players.find((p) => p.id === id);
                return src && player ? (
                  <a key={index} href={profile(src, id, route)}>
                    {player.name}
                  </a>
                ) : (
                  '–'
                );
              }) ||
                last.editorial.ground?.stationStory ||
                last.editorial.story ||
                t.missing}
            </p>
            <strong>{(after ?? last).data.manager}</strong>
            <small>
              {(after ?? last).editorial.ground?.city || clubName((after ?? last).data)} ·{' '}
              {(after ?? last).day}
            </small>
          </div>
          <StationMap legs={groups} route={route} />
          <div className="fm-line">
            <a href={route('atlas')}>{t.atlas} →</a>
            <span>
              {last.data.game} · {t.stationCount} {groups.length}{' '}
              {km != null ? ' · ' + km.toLocaleString(t.intl) + ' km' : ''} · {t.episode} {frames[0]!.episode}
              –{last.episode}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
export function LeagueCurve({ frames, competition, route }: Props & { competition: string }) {
  const { fm: t } = useMessages();
  const last = frames.at(-1)!;
  const league = competition || last.data.league;
  const data = frames
    .filter(
      (f) =>
        f.season === last.season && f.data.team === last.data.team && f.editorial.sections.includes('season'),
    )
    .flatMap((f) => {
      const row = f.data.tables.find(
        (r) => r.team === f.data.team && r.competition === league && r.position > 0,
      );
      return row ? [{ f, row }] : [];
    });
  const latest = data.at(-1);
  if (!latest || latest.f.id !== last.id) return null;
  const table = last.data.tables.filter((r) => r.competition === league && r.stage === latest.row.stage);
  const n = Math.max(...data.map((v) => v.row.position), table.length, 2);
  const x = (i: number) => (data.length === 1 ? 300 : 18 + (564 * i) / (data.length - 1));
  const y = (rank: number) => 15 + (110 * (rank - 1)) / (n - 1);
  return (
    <div className="fm-curve fm-inset fm-stack">
      <div className="fm-line">
        <h3>
          {t.curve} · {league}
        </h3>
        <strong>№ {latest.row.position}</strong>
      </div>
      {data.length > 1 && (
        <svg
          viewBox="0 0 600 146"
          role="img"
          aria-label={t.curve + ' · ' + data.map((v) => v.row.position).join(' → ')}
        >
          {[0, 1, 2].map((i) => (
            <path key={i} d={'M 16 ' + (15 + 55 * i) + ' h568'} stroke="currentColor" opacity=".14" />
          ))}
          <polyline
            points={data.map(({ row }, i) => x(i) + ',' + y(row.position)).join(' ')}
            stroke="currentColor"
            strokeWidth="4"
            fill="none"
          />
          {data.map(({ row, f }, i) => (
            <circle key={f.id} cx={x(i)} cy={y(row.position)} r="6" fill="currentColor">
              <title>{f.day + ' · ' + row.position}</title>
            </circle>
          ))}
        </svg>
      )}
      <div className="fm-row">
        {data.map(({ row, f }) => (
          <a href={route('season', '', f)} key={f.id}>
            #{f.episode} · {row.position}.
          </a>
        ))}
      </div>
      <strong>{t.gaps}</strong>
      <div className="fm-row">
        {table
          .filter((r) => r.team !== latest.row.team && Math.abs(r.position - latest.row.position) === 1)
          .map((r) => (
            <span key={r.team}>
              {r.name} · {r.points > latest.row.points ? '+' : ''}
              {r.points - latest.row.points} {t.points}
            </span>
          ))}
      </div>
    </div>
  );
}

function ClubFinances({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const [all, period] = useState(false);
  const [metric, measure] = useState<'budget' | 'balance' | 'expenses' | 'income'>('balance');
  const latest = frames.at(-1)!;
  if (!latest.editorial.sections.includes('budget')) return null;
  const months = new Map<string, { month: string; amount: number; f: Frame; currency: string }>();
  const currency = latest.data.finances.at(-1)?.currency ?? '';
  for (const f of frames) {
    if (!f.editorial.sections.includes('budget') || (!all && f.season !== latest.season)) continue;
    for (const row of f.data.finances) {
      const amount = row[metric];
      if (amount == null || row.month > f.day || (row.currency ?? '') !== currency) continue;
      months.set(row.month, { month: row.month, amount, f, currency });
    }
  }
  const entries = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  const max = Math.max(1, ...entries.map((v) => Math.abs(v.amount)));
  const delta = entries.length > 1 ? entries.at(-1)!.amount - entries[0]!.amount : undefined;
  const metrics = {
    balance: t.labelBalance,
    budget: t.labelBudget,
    expenses: t.labelExpenses,
    income: t.labelIncome,
  };
  return (
    <section className="fm-card fm-stack">
      <div className="fm-line">
        <h2>{t.budget}</h2>
        <label className="fm-check">
          <input type="checkbox" checked={all} onChange={(e) => period(e.target.checked)} />
          {t.allTime}
        </label>
      </div>
      <div className="fm-row">
        {(Object.keys(metrics) as (keyof typeof metrics)[]).map((k) => (
          <button
            className="btn small"
            aria-pressed={metric === k}
            type="button"
            onClick={() => measure(k)}
            key={k}
          >
            {metrics[k]}
          </button>
        ))}
      </div>
      {delta != null && (
        <h3>
          {metrics[metric]} · Δ {delta > 0 ? '+' : ''}
          {delta.toLocaleString(t.intl)} {currency}
        </h3>
      )}
      {!entries.length && <p>{t.missing}</p>}
      <div className="fm-ledger">
        {entries.toReversed().map(({ month, amount, f }) => (
          <a key={month} href={route('club', '', f)}>
            <small>{month}</small>
            <span>
              <i data-loss={amount < 0} style={{ width: (Math.abs(amount) / max) * 100 + '%' }} />
            </span>
            <strong>
              {amount.toLocaleString(t.intl)} {currency}
            </strong>
          </a>
        ))}
      </div>
    </section>
  );
}
