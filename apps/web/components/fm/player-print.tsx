import { positionUnit, seasonDetails, type Frame, type Player, type PortraitRule } from '@aera/core/fm';
import { type Attribute, type Route, attributes } from '@/lib/fm-analysis';
import { fields, type Figures, type Scorebook } from '@/lib/fm-scorebook';
import { useMessages } from '../i18n';
import { Face } from './photography';
import { Star } from './navigation';
import { clubName } from './common';

export type Words = ReturnType<typeof useMessages>['fm'];
export const sourceName = (kind: Figures['kind'], t: Words) =>
  ({
    overall: t.overallFM,
    league: t.importLeague,
    cup: t.cupFM,
    continental: t.continentalFM,
    international: t.nationalFM,
    non_competitive: t.friendlyFM,
    reports: t.reportsFM,
  })[kind];
export const fieldName = (k: (typeof fields)[number], t: Words) =>
  k === 'starts' ? t.labelStartingEleven : t[k];
export function metricName(metric: PortraitRule['metric'], t: Words) {
  return {
    appearances: t.appearances,
    starts: t.labelStartingEleven,
    goals: t.goals,
    assists: t.assists,
    minutes: t.minutes,
    rating: t.rating,
    contributions: t.scoringFM,
    expectedGoals: 'xG',
    expectedAssists: 'xA',
    shots: t.shots,
    onTarget: t.onTargetFM,
    passes: t.passesFM,
    completed: t.completedFM,
    keyPasses: t.keyPassesFM,
    interceptions: t.interceptionsFM,
    tacklesWon: t.tacklesWonFM,
    cleanSheets: t.cleanSheetsFM,
    playerOfMatch: t.playerOfMatchFM,
    distanceKm: t.distanceKmFM,
    sprints: t.sprintsFM,
    yellowCards: t.yellowsFM,
    redCards: t.redsFM,
  }[metric];
}
export const attrName = (k: Attribute, t: Words) => (k === 'heading' ? t.headingFM : t[k]);
export const formatNumber = (n: number | undefined, t: Words) =>
  n?.toLocaleString(t.intl, { maximumFractionDigits: 2 }) ?? '–';
export const printDate = (day: string, t: Words) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString(t.intl, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export const teamName = (group: string | undefined, t: Words) =>
  group && /^\d+$/.test(group) ? t.team + ' ' + group : group;
export const serial = (n: number) => String(n + 1).padStart(3, '0');
export const band = (v?: number) =>
  v == null ? 'empty' : v >= 16 ? 'elite' : v >= 12 ? 'high' : v >= 8 ? 'mid' : 'low';
export const shortName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
export function Portrait({ p, f }: { p: Player; f: Frame }) {
  return <Face player={p} frame={f} fallback={<PlayerKit name={p.name} />} />;
}
export function PlayerKit({ name }: { name: string }) {
  return (
    <svg className="fm-kit" viewBox="0 0 128 124" aria-hidden="true">
      <path
        d="M46 7 27 13 4 45l22 14 9-12-2 68q31 6 62 0l-2-68 9 12 22-14-23-32-19-6q-18 20-36 0Z"
        fill="var(--press-shirt,#126052)"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="m40 11 2 104m13-98 1 99m16-99-1 99M87 11l-2 104"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        opacity=".10"
      />
      <path
        d="M43 8q21 28 42 0M9 39l21 14m68 0 21-14M33 109q31 5 62 0"
        fill="none"
        stroke="var(--press-gold,#f8d691)"
        strokeWidth="4"
      />
      <path d="M37 12 27 17 14 34m77-22 10 5 13 17" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M76 32h11v8l-5.5 3-5.5-3Z" fill="var(--press-gold,#f8d691)" />
      <text
        x="64"
        y="81"
        fill="currentColor"
        fontFamily="system-ui,sans-serif"
        fontWeight="900"
        fontSize="28"
        textAnchor="middle"
      >
        {shortName(name)}
      </text>
    </svg>
  );
}
export function PlayerLine({
  p,
  f,
  route,
  star = false,
  extra,
}: {
  p: Player;
  f: Frame;
  route: Route;
  star?: boolean;
  extra?: string;
}) {
  const { fm: t } = useMessages();
  return (
    <div className="fm-playerline" data-unit={positionUnit(p)}>
      <Portrait p={p} f={f} />
      <div>
        {f.editorial.sections.includes('profiles') ? (
          <a href={route('profiles', p.id, f)}>{p.name}</a>
        ) : (
          <strong>{p.name}</strong>
        )}
        <small>{[p.position, teamName(p.group, t), extra].filter(Boolean).join(' · ')}</small>
      </div>
      {star && <Star player={p} />}
    </div>
  );
}
export function NumberCell({ row, k }: { row?: Figures; k: (typeof fields)[number] }) {
  const { fm: t } = useMessages();
  const n = row?.[k];
  return (
    <span className="fm-number" data-rate={k === 'rating' && n != null ? band(n * 2) : undefined}>
      {formatNumber(n, t)}
    </span>
  );
}
export function SeasonStrip({ p, stats }: { p: Player; stats: Scorebook }) {
  const { fm: t } = useMessages();
  const rows = stats.all(p.id),
    value = stats.read(p.id);
  if (!value) return <p className="fm-nofigures">{t.noStatsFM}</p>;
  const extra = seasonDetails.filter((k) => rows.some((row) => row[k] != null));
  return (
    <section className="fm-season-strip">
      <header>
        <h3>{t.seasonStatsFM}</h3>
        <span>{sourceName(value.kind, t)}</span>
      </header>
      <dl>
        {fields.map((k) => (
          <div key={k}>
            <dt>{fieldName(k, t)}</dt>
            <dd>
              <NumberCell row={value} k={k} />
            </dd>
          </div>
        ))}
      </dl>
      {extra.length > 0 && (
        <details className="fm-season-extra">
          <summary>
            {t.seasonMoreFM} · {extra.length}
          </summary>
          <div className="fm-table" role="region" tabIndex={0} aria-label={t.seasonMoreFM}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t.metric}</th>
                  {rows.map((row) => (
                    <th scope="col" key={row.kind}>
                      {sourceName(row.kind, t)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {extra.map((k) => (
                  <tr key={k}>
                    <th scope="row">{metricName(k, t)}</th>
                    {rows.map((row) => (
                      <td key={row.kind}>{formatNumber(row[k], t)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {rows.length > 1 && (
        <details>
          <summary>
            {t.profileStatsFM} · {t.competition}
          </summary>
          <div className="fm-table" role="region" tabIndex={0} aria-label={t.profileStatsFM}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t.competition}</th>
                  {fields.map((k) => (
                    <th scope="col" key={k}>
                      {fieldName(k, t)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.kind}>
                    <th scope="row">{sourceName(row.kind, t)}</th>
                    {fields.map((k) => (
                      <td key={k}>
                        <NumberCell k={k} row={row} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
export function PlayerCover({
  p,
  f,
  age,
  route,
  sponsors,
  community,
}: {
  p: Player;
  f: Frame;
  age?: number;
  route: Route;
  sponsors: boolean;
  community: boolean;
}) {
  const { fm: t } = useMessages();
  return (
    <article className="fm-profile fm-dossier" data-unit={positionUnit(p)}>
      <div className="fm-press-art">
        <Portrait p={p} f={f} />
        {p.position && <b>{p.position}</b>}
      </div>
      <div className="fm-dossier-copy">
        <div className="fm-line">
          <span className="fm-kicker">
            {clubName(f.data)} / {f.season}
          </span>
          <Star player={p} />
        </div>
        <h2>{p.name}</h2>
        <div className="fm-bio">
          {[
            p.role,
            teamName(p.group, t),
            p.nation,
            age != null ? age + ' ' + t.labelYearsOld : null,
            p.height && p.height + ' cm',
            p.status,
            p.loan,
          ]
            .filter(Boolean)
            .map((x, i) => (
              <span key={i}>{x}</span>
            ))}
        </div>
        <small>
          {[
            p.born && t.birthDateFM + ' ' + printDate(p.born, t),
            t.date + ' ' + printDate(f.day, t),
            '#' + p.id,
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
        {(sponsors || community) && (
          <div className="fm-row">
            {sponsors && (
              <a className="btn small" href={route('sponsors', p.id)}>
                {t.sponsor} →
              </a>
            )}
            {community && (
              <a className="btn small" href={route('community', p.id)}>
                {t.scouts} →
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
export function SkillMatrix({
  players,
  f,
  route,
  sort,
  order,
}: {
  players: Player[];
  f: Frame;
  route: Route;
  sort: (v: string) => void;
  order: string;
}) {
  const { fm: t } = useMessages();
  const cols = attributes.filter((k) => f.data.players.some((p) => p.attributes?.[k] != null));
  return (
    <div className="fm-stack">
      <div className="fm-ink-key">
        <b>{t.ratingScaleFM}</b>
        {[1, 8, 12, 16].map((n, i) => (
          <span data-band={band(n)} key={n}>
            {['1–7', '8–11', '12–15', '16–20'][i]}
          </span>
        ))}
      </div>
      <div className="fm-table fm-journal fm-matrix" tabIndex={0} role="region" aria-label={t.attributes}>
        <table>
          <caption>{t.attributes}</caption>
          <thead>
            <tr>
              <th scope="col">{t.player}</th>
              {cols.map((k) => (
                <th scope="col" key={k} aria-sort={order === k ? 'descending' : undefined}>
                  <button type="button" onClick={() => sort(order === k ? '' : k)}>
                    {attrName(k, t)}
                    {order === k ? ' ↓' : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  <PlayerLine p={p} f={f} route={route} />
                </th>
                {cols.map((k) => (
                  <td key={k}>
                    <span data-band={band(p.attributes?.[k])}>{p.attributes?.[k] ?? '–'}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
