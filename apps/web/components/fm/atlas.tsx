import type { Frame } from '@aera/core/fm';
import { useEffect, useId, useRef, useState } from 'react';
import { useMessages } from '../i18n';
import { flight, itinerary, mapLayout, stationColour, type Itinerary } from '@/lib/fm-atlas';
import type { Route } from '@/lib/fm-analysis';
import { useClubArt } from './photography';

type MapProps = {
  plan: Itinerary;
  route?: Route;
  reset?: () => void;
  selected?: string;
  choose?: (v: string) => void;
};
type Outlines = Record<string, string>;
let atlas: Promise<Outlines> | undefined;
function useAtlas() {
  const [land, show] = useState<Outlines>();
  useEffect(() => {
    atlas ??= fetch('/fm-reader/atlas.json').then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    });
    atlas.then(show).catch(() => {
      atlas = undefined;
    });
  }, []);
  return land;
}
function Trophy() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" className="fm-cup">
      <path
        d="M7 3h10v6c0 8-10 8-10 0ZM7 5H3q0 7 5 7m9-7h4q0 7-5 7M12 15v5m-5 1h10"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function StationMap({ legs, route }: { legs: Frame[][]; route: Route }) {
  return <MapCanvas plan={itinerary(legs)} route={route} />;
}
function MapCanvas({ plan, route, reset, selected, choose }: MapProps) {
  const { fm: t } = useMessages();
  const ref = useRef<HTMLDivElement>(null),
    uid = useId().replace(/[^\w-]/g, '');
  const [size, resize] = useState({ width: 840, height: 520 });
  const land = useAtlas();
  const [zoom, magnify] = useState(1);
  const [offset, move] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const { width, height } = size;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0)
        resize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) });
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  function change(factor: number) {
    const next = Math.max(1, Math.min(16, zoom * factor));
    magnify(next);
    move({ x: (offset.x * next) / zoom, y: (offset.y * next) / zoom });
  }
  function shift(x: number, y: number) {
    const limit = (n: number, max: number) => Math.max(-max, Math.min(max, n));
    move({ x: limit(x, width * zoom * 0.47), y: limit(y, height * zoom * 0.47) });
  }
  const layout = mapLayout(plan, width, height, zoom, offset);
  const url = (v: string) => 'url(#' + uid + v + ')';
  const active = layout?.dots.find((g) => g.key === selected);
  return (
    <div className="fm-chart-map" ref={ref}>
      {!layout ? (
        <p className="fm-chart-empty">{t.noGeoFM}</p>
      ) : (
        <>
          <svg
            className="fm-map"
            viewBox={'0 0 ' + width + ' ' + height}
            aria-label={t.mapFM + ' · ' + t.dragMapFM}
            role="group"
            tabIndex={0}
            style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
            onKeyDown={(e) => {
              if (e.currentTarget !== e.target) return;
              const actions: Record<string, () => void> = {
                ArrowLeft: () => shift(offset.x + 50, offset.y),
                ArrowRight: () => shift(offset.x - 50, offset.y),
                ArrowUp: () => shift(offset.x, offset.y + 50),
                ArrowDown: () => shift(offset.x, offset.y - 50),
                '+': () => change(1.5),
                '-': () => change(1 / 1.5),
                Home: () => {
                  move({ x: 0, y: 0 });
                  magnify(1);
                },
              };
              if (Object.hasOwn(actions, e.key)) {
                e.preventDefault();
                actions[e.key]!();
              }
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest('a,[role=button]')) return;
              drag.current = { id: e.pointerId, x: e.clientX - offset.x, y: e.clientY - offset.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const p = drag.current;
              if (p?.id === e.pointerId) shift(e.clientX - p.x, e.clientY - p.y);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <defs>
              <pattern
                id={uid + 'grid'}
                patternUnits="userSpaceOnUse"
                x={layout.tx}
                y={layout.ty}
                width={layout.sx * 2 ** Math.round(Math.log2(85 / layout.sx))}
                height={layout.sy * 2 ** Math.round(Math.log2(85 / layout.sy))}
              >
                <path d="M0 200V0H200" stroke="currentColor" strokeWidth="1" fill="none" />
              </pattern>
              <pattern id={uid + 'etch'} patternUnits="userSpaceOnUse" width="5" height="5">
                <path d="M0 5L5 0" stroke="currentColor" strokeWidth=".5" />
              </pattern>
              <marker
                id={uid + 'arrow'}
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M0 0L10 5L0 10L3 5Z" fill="var(--map-ink)" />
              </marker>
              {land && (
                <g id={uid + 'land'}>
                  {Object.entries(land).map(([code, d]) => (
                    <path key={code} d={d} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
                  ))}
                </g>
              )}
            </defs>
            <g aria-hidden="true" pointerEvents="none">
              <rect width="100%" height="100%" fill={url('etch')} opacity=".11" />
              <g
                transform={
                  'translate(' +
                  layout.tx +
                  ' ' +
                  layout.ty +
                  ') scale(' +
                  layout.sx / 100 +
                  ' ' +
                  layout.sy / 100 +
                  ')'
                }
                strokeLinejoin="round"
              >
                {!land ? (
                  <image href="/fm-reader/land.svg" width={36000} height={18000} x={-18000} y={-9000} />
                ) : (
                  <>
                    {[14, 10, 6, 2].map((stroke, i) => (
                      <use
                        key={stroke}
                        href={'#' + uid + 'land'}
                        fill="none"
                        stroke="var(--map-coast)"
                        opacity={[0.12, 0.15, 0.26, 0.72][i]}
                        strokeWidth={stroke}
                      />
                    ))}
                    <use href={'#' + uid + 'land'} fill="var(--map-paper)" />
                    {[...plan.countries].map(
                      (code) =>
                        code &&
                        Object.hasOwn(land, code) && (
                          <path key={code} d={land[code]} fillRule="evenodd" fill="var(--map-visited)" />
                        ),
                    )}
                    <use
                      href={'#' + uid + 'land'}
                      fill="none"
                      stroke="var(--map-coast)"
                      opacity=".8"
                      strokeWidth=".95"
                      strokeDasharray="4 3"
                    />
                  </>
                )}
              </g>
              <rect width="100%" height="100%" fill={url('grid')} opacity=".17" />
              {layout.pins.length === 1 &&
                layout.dots.map((v) => (
                  <path key={v.key} d={flight(layout.pins[0]!.origin, v.origin)} className="fm-trip" />
                ))}
              {layout.pins.slice(1).map((b, i) => {
                const a = layout.pins[i]!;
                if (b.number !== a.number + 1) return null;
                return (
                  <path key={b.number} className="fm-flight" d={flight(a, b)} markerMid={url('arrow')} />
                );
              })}
            </g>
            {layout.dots.map((v) => {
              const name =
                v.stadium +
                ' · ' +
                v.point.city +
                ' · ' +
                t.labelWins +
                ' ' +
                v.record.wins +
                ' · ' +
                t.labelDraws +
                ' ' +
                v.record.draws +
                ' · ' +
                t.labelLosses +
                ' ' +
                v.record.losses;
              const mark = () => choose?.(selected === v.key ? '' : v.key);
              return (
                <g
                  key={v.key}
                  className="fm-venue-dot"
                  data-tone={v.tone}
                  transform={'translate(' + v.x + ' ' + v.y + ')'}
                  role={choose ? 'button' : 'img'}
                  tabIndex={choose ? 0 : undefined}
                  aria-label={name}
                  aria-pressed={choose ? selected === v.key : undefined}
                  onClick={mark}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      mark();
                    }
                  }}
                >
                  <title>{name}</title>
                  <line x2={v.origin.x - v.x} y2={v.origin.y - v.y} stroke="var(--map-coast)" />
                  <circle r="13" fill="transparent" className="fm-dot-focus" />
                  <circle
                    r={Math.min(10, 3 + Math.sqrt(v.record.count) * 2)}
                    fill="var(--dot)"
                    stroke="var(--map-paper)"
                    strokeWidth="1.5"
                  />
                  {v.label && (
                    <text x={v.label.x} y={v.label.y} dy=".35em">
                      {v.point.city}
                    </text>
                  )}
                </g>
              );
            })}
            {layout.pins.map((s) => (
              <a
                key={s.number}
                href={(route ? route('atlas') : '') + '#station-' + (s.number - 1)}
                aria-label={
                  s.number +
                  ' ' +
                  s.point.city +
                  (s.point.city === s.name ? '' : ' · ' + s.name) +
                  ' · ' +
                  s.firstDay
                }
              >
                <title>{s.name + ' · ' + s.firstDay}</title>
                <g transform={'translate(' + s.x + ' ' + s.y + ')'}>
                  <line
                    x2={s.origin.x - s.x}
                    y2={s.origin.y - s.y}
                    stroke="var(--map-ink)"
                    strokeWidth={1.5}
                  />
                  <circle r={16} fill={stationColour(s.number)} stroke="#fffdf4" strokeWidth="2.5" />
                  <text className="fm-pin-no" y="5">
                    {s.number + ' '}
                  </text>
                  {s.label && (
                    <text className="fm-map-name" x={s.label.x} y={s.label.y} dy=".35em">
                      {s.point.city}
                    </text>
                  )}
                </g>
              </a>
            ))}
          </svg>
          <svg aria-hidden="true" viewBox="0 0 42 62" width={38} className="fm-north">
            <text
              x="21"
              y="12"
              textAnchor="middle"
              fontSize={13}
              fontFamily="Georgia"
              fontWeight="bold"
              fill="currentColor"
            >
              N
            </text>
            <circle cx="21" cy="37" r="14" stroke="currentColor" fill="none" />
            <path d="M21 16L27 41L21 38L15 41Z" fill="currentColor" />
            <path d="M21 57L26 42L21 39L16 42Z" fill="none" stroke="currentColor" />
          </svg>
          <div className="fm-map-controls">
            <button type="button" aria-label={t.zoomInFM} disabled={zoom >= 16} onClick={() => change(1.5)}>
              +
            </button>
            <button
              type="button"
              aria-label={t.zoomOutFM}
              disabled={zoom <= 1}
              onClick={() => change(1 / 1.5)}
            >
              −
            </button>
          </div>
          <span className="fm-map-scale">
            <b style={{ width: layout.bar }} />
            {layout.km} km
          </span>
          <button
            type="button"
            className="fm-map-reset"
            onClick={() => {
              move({ x: 0, y: 0 });
              magnify(1);
              reset?.();
            }}
          >
            ⤢ {t.allMap}
          </button>
          {active && (
            <div className="fm-map-popup" data-top={active.y > height / 2} aria-live="polite">
              <button onClick={() => choose?.('')} aria-label={t.closeFM}>
                ×
              </button>
              <strong>{active.stadium}</strong>
              <small>
                {active.point.city} · {t.mapGamesFM} {active.record.count}
              </small>
              <span>
                {t.labelWins} {active.record.wins} · {t.labelDraws} {active.record.draws} · {t.labelLosses}{' '}
                {active.record.losses}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ClubButton({
  stop,
  selected,
  onClick,
}: {
  stop: Itinerary['stops'][number];
  selected: boolean;
  onClick: () => void;
}) {
  const { fm: t } = useMessages();
  const crest = useClubArt(stop.last);
  return (
    <button className="fm-stop" aria-pressed={selected} onClick={onClick}>
      <b style={{ background: stationColour(stop.number) }}>{stop.number}</b>
      <span>
        <strong>{stop.name}</strong>
        <small>
          {stop.period}
          {!!stop.titles && (
            <>
              {' '}
              · <Trophy /> {stop.titles} {t.heading}
            </>
          )}
        </small>
      </span>
      {crest && <img src={crest.src} width={33} height={33} alt={crest.alt} />}
    </button>
  );
}

export function RouteAtlas({
  legs,
  focus,
  locate,
  route,
  group,
  toggle,
}: {
  legs: Frame[][];
  focus: string;
  locate: (v: string) => void;
  route: Route;
  group: boolean;
  toggle: () => void;
}) {
  const { fm: t } = useMessages();
  const [key, choose] = useState('');
  const plan = itinerary(legs, focus);
  const { selected, places, stops, games, honours, countries, grounds } = plan;
  const venue = grounds.find((v) => v.key === key);
  const displayed = venue?.games ?? games;
  const missing =
    places.length -
    grounds.length +
    (selected ? Number(!selected.point) : stops.length - plan.markers.length);
  const videos = games.filter((g) => g.m.video).length;
  const select = (v: string) => {
    choose('');
    locate(v);
  };
  return (
    <div className="fm-route-chart">
      <div className="fm-chart-index">
        <header>
          <small>
            {t.journey} /{' '}
            {[...new Set([legs[0]?.[0]?.day.slice(0, 4), stops.at(-1)?.last.day.slice(0, 4)])].join(' – ')}
          </small>
          <h2>{t.mapFM}</h2>
          <dl>
            {[
              [selected || stops.length === 1 ? t.stationFM : t.stationCount, selected ? 1 : stops.length],
              [countries.size === 1 ? t.editorCountry : t.countriesFM, countries.size],
              [places.length === 1 ? t.mapPlaceFM : t.placesFM, places.length],
              [games.length === 1 ? t.mapFixtureFM : t.mapFixturesFM, games.length],
              ['Video', videos],
            ].map(
              ([label, count]) =>
                !!count && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{count}</dd>
                  </div>
                ),
            )}
          </dl>
        </header>
        <div className="fm-route-stops">
          {stops.length > 1 && (
            <button className="fm-stop fm-all-stops" aria-pressed={!selected} onClick={() => select('')}>
              <b>◎</b>
              {t.allMap}
            </button>
          )}
          {stops.map((s) => (
            <ClubButton
              key={s.number}
              stop={s}
              selected={selected === s || stops.length === 1}
              onClick={() => select(selected === s ? '' : String(s.number))}
            />
          ))}
        </div>
        {(group || stops.length > 1) && (
          <label className="fm-check">
            <input
              type="checkbox"
              checked={group}
              onChange={() => {
                toggle();
                select('');
              }}
            />
            {t.labelGroupSpellsByClub}
          </label>
        )}
        {missing > 0 && (
          <small>
            {t.unknownPlacesFM} · {missing}
          </small>
        )}
      </div>
      <div className="fm-chart-sheet">
        <MapCanvas
          key={focus + String(group)}
          plan={plan}
          selected={key}
          choose={choose}
          reset={() => select('')}
        />
        <div className="fm-chart-key">
          <span data-tone="win">{t.moreWinsFM}</span>
          <span data-tone="even">{t.levelFM}</span>
          <span data-tone="loss">{t.moreLossesFM}</span>
          <span>
            <i aria-hidden="true" /> {t.venueKeyFM}
          </span>
          <small>Natural Earth · Wikidata</small>
        </div>
      </div>
      <div className="fm-chart-results">
        {honours.length > 0 && !venue && (
          <div>
            <h3>
              <Trophy /> {t.titleFinalFM}
            </h3>
            {honours.slice(0, 5).map(({ h, f }, i) => {
              const match = h.match && games.find((g) => g.f.season === f.season && g.m.id === h.match);
              return (
                <a key={i} href={match ? route('matches', match.m.id, match.f) : route('honours', '', f)}>
                  <strong>{h.title}</strong>
                  <small>
                    {f.season}
                    {match ? ' · ' + match.m.homeGoals + ':' + match.m.awayGoals : ''}
                  </small>
                </a>
              );
            })}
            {honours.length > 5 && <a href={route('yearbook') + '&volume=finalsFM'}>{t.yearbook} ↗</a>}
          </div>
        )}
        {displayed.length > 0 && (
          <div>
            <h3>{venue?.stadium ?? (games.length === 1 ? t.mapFixtureFM : t.mapFixturesFM)}</h3>
            {displayed
              .toReversed()
              .slice(0, 6)
              .map(({ m, f, side, scored, conceded }) => (
                <div className="fm-score-row" key={f.season + m.id}>
                  <a href={route('matches', m.id, f)}>
                    <span>
                      {side ? m.home : m.away}
                      <small>{m.day}</small>
                    </span>
                    <b data-tone={scored > conceded ? 'win' : scored === conceded ? 'even' : 'loss'}>
                      {scored} : {conceded}
                    </b>
                  </a>
                  {m.video && (
                    <a
                      href={m.video}
                      aria-label={'Video · ' + m.home + ' – ' + m.away}
                      target="_blank"
                      rel="noreferrer"
                    >
                      ▶
                    </a>
                  )}
                </div>
              ))}
            {displayed.length > 6 && (
              <a
                href={
                  route('atlas') +
                  (venue
                    ? '&findMatch=' + encodeURIComponent(venue.games[0]!.m.stadium ?? venue.stadium)
                    : '')
                }
              >
                {t.placesFM} ↗
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
