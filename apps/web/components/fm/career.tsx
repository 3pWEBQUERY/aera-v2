import type { Frame } from '@aera/core/fm';
import { useMessages } from '../i18n';
import { distinctions, recordOf, register, results, travel, type Route } from '@/lib/fm-analysis';
import { clubName } from './common';
import { Star } from './navigation';

type Props = { frames: Frame[]; route: Route };
export function CareerSummary({ frames, stations, route }: Props & { stations: number }) {
  const { fm: t } = useMessages();
  const record = recordOf(results(frames)),
    km = travel(frames);
  const titles = distinctions(frames).filter(({ h }) => h.kind === 'title');
  const first = frames[0]!,
    last = frames.at(-1)!;
  return (
    <div className="fm-stack fm-career">
      <div className="fm-line">
        <div>
          <small>
            {first.day} – {last.day}
          </small>
          <h2>{t.journeyTotals}</h2>
        </div>
        <div className="fm-row">
          {first.editorial.video && (
            <a href={first.editorial.video} rel="noreferrer" target="_blank">
              Video · #{first.episode} ↗
            </a>
          )}
          {last.editorial.sections.includes('season') && (
            <a className="btn small" href={route('season', '', last)}>
              {last.season} →
            </a>
          )}
        </div>
      </div>
      <dl className="fm-facts">
        <div>
          <dt>{t.stationCount}</dt>
          <dd>{stations}</dd>
        </div>
        <div>
          <dt>{t.episode}</dt>
          <dd>{new Set(frames.map((f) => f.episode)).size}</dd>
        </div>
        {km != null && (
          <div>
            <dt>{t.travelKm}</dt>
            <dd>{km.toLocaleString(t.intl)} km</dd>
          </div>
        )}
        {!!titles.length && (
          <div>
            <dt>{t.heading}</dt>
            <dd>{titles.length}</dd>
          </div>
        )}
        {!!record.count && (
          <>
            <div>
              <dt>{t.labelRecordedMatches.replace(' ·', '')}</dt>
              <dd>{record.count}</dd>
            </div>
            <div>
              <dt>{t.goals}</dt>
              <dd>
                {record.scored} : {record.conceded}
              </dd>
            </div>
            <div>
              <dt>{t.perGame}</dt>
              <dd>{record.ppg?.toLocaleString(t.intl, { maximumFractionDigits: 2 })}</dd>
            </div>
          </>
        )}
      </dl>
      {!!record.count && (
        <div>
          <div className="fm-outcomes" aria-hidden="true">
            {[record.wins, record.draws, record.losses].map((count, i) => (
              <span key={i} style={{ flexGrow: count }} />
            ))}
          </div>
          <div className="fm-record-labels">
            <span>
              {t.labelWins} {record.wins}
            </span>
            <span>
              {t.labelDraws} {record.draws}
            </span>
            <span>
              {t.labelLosses} · {record.losses}
            </span>
          </div>
        </div>
      )}
      {titles.length > 0 && (
        <div className="fm-row">
          {titles.toReversed().map(({ f, h }, i) => (
            <a className="fm-trophy" key={i} href={route('honours', '', f)}>
              {f.season} · {h.title}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
export function StationSeasons({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const last = new Map<string, Frame>();
  for (const f of frames) if (f.editorial.sections.includes('season')) last.set(f.season, f);
  const legends = distinctions(frames).filter(({ h }) => h.kind === 'legend' && h.player);
  return (
    <>
      {[...last.values()].map((f) => {
        const d = f.data;
        const table =
          d.tables.find((r) => r.team === d.team && r.competition === d.league) ??
          d.tables.find((r) => r.team === d.team);
        return (
          <a key={f.id} className="fm-line" href={route('season', '', f)}>
            <strong>
              {f.season} · {table?.competition ?? d.league}
            </strong>
            <span>
              {table && '#' + table.position + ' · ' + table.points + ' ' + t.points} {table?.outcome} →
            </span>
          </a>
        );
      })}
      {!!legends.length && (
        <div className="fm-row">
          {legends.map(({ h, f }, i) => (
            <a
              key={i}
              href={
                f.editorial.sections.includes('profiles')
                  ? route('profiles', h.player, f)
                  : route('honours', '', f)
              }
            >
              {t.editorLegend} · {h.title} ↗
            </a>
          ))}
        </div>
      )}
    </>
  );
}

export function Alumni({ frames, route }: Props) {
  const { fm: t } = useMessages();
  const current = frames.at(-1)!;
  if (!current.editorial.sections.some((k) => k === 'profiles' || k === 'squad')) return null;
  const people = register(frames).filter((x) => x.clubs.size);
  const former = people.filter(
    (x) =>
      x.frame !== current ||
      x.player.retired ||
      (x.player.team && x.player.team !== current.data.team && x.player.club !== current.data.club),
  );
  const stages = people.filter((x) => x.clubs.size > 1);
  return (
    <>
      {[
        { label: t.acrossClubs, list: stages },
        { label: t.labelFormerPlayers, list: former },
      ]
        .filter((g) => g.list.length)
        .map(({ label, list }) => (
          <details className="fm-inset" key={label}>
            <summary>
              {label} · {list.length}
            </summary>
            {list.map(({ player, frame, clubs }) => {
              const target = frame.editorial.sections.includes('profiles')
                ? route('profiles', player.id, frame)
                : route('squad', '', frame) + '&findPlayer=' + encodeURIComponent(player.id);
              const location =
                frame.data.clubs.find((c) => c.id === player.club)?.name ??
                (frame.data.team === player.team ? clubName(frame.data) : undefined);
              return (
                <div className="fm-line" key={player.id}>
                  <span className="fm-row">
                    <Star player={player} />
                    <a href={target}>
                      {player.name} · #{player.id}
                    </a>
                  </span>
                  <span>
                    {[player.status, player.loan, location, clubs.size > 1 && clubs.size + ' × ' + t.club]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <small>
                    {t.untilNow} · {frame.day}
                  </small>
                </div>
              );
            })}
          </details>
        ))}
    </>
  );
}
