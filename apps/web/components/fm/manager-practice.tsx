import { Face } from './photography';
import { useState } from 'react';
import { contribution, evaluate, viewEnabled, points, roundInput, type Frame } from '@aera/core/fm';
import { performances, spell } from '@/lib/fm-analysis';
import { useMessages } from '../i18n';

// Never write practice teams to a round or evaluate a future fixture.
export function ManagerPractice({ frames }: { frames: Frame[] }) {
  const { fm: t } = useMessages();
  const [ids, pick] = useState<string[]>([]);
  const [captain, choose] = useState('');
  const [show, reveal] = useState(false);
  const last = frames.at(-1)!;
  const [since, setSince] = useState('');
  const options = spell(frames).filter(
    (f) => f.episode !== last.episode && f.day < last.day && viewEnabled(f.editorial, 'practiceManager'),
  );
  const start = options.find((v) => v.id === since) ?? options.at(-1);
  const empty = <p className="fm-card">{t.labelNoRoundsPublishedForThis}</p>;
  if (!start || ![start, last].every((f) => viewEnabled(f.editorial, 'practiceManager'))) return empty;
  const candidates = performances(last, start).squad.filter(
    ({ stats: s }) => s.goals != null && s.assists != null && s.appearances != null,
  );
  const periods = options.length > 1 && (
    <label className="fm-field">
      {t.periodFM}
      <select
        value={start.id}
        onChange={(ev) => {
          setSince(ev.target.value);
          pick([]);
          choose('');
          reveal(false);
        }}
      >
        {options.map((v) => (
          <option value={v.id} key={v.id}>
            #{v.episode} · {v.day} — {last.day}
          </option>
        ))}
      </select>
    </label>
  );
  if (candidates.length < 5)
    return (
      <div className="fm-card fm-stack">
        {periods}
        {empty}
      </div>
    );
  const team = candidates.filter(({ player }) => ids.includes(player.id));
  const ready = team.length === 5 && ids.includes(captain);
  const rules = roundInput.parse({
    kind: 'manager',
    title: t.manager,
    deadline: last.day + 'T00:00:00Z',
    team: last.data.team,
    target: last.day,
    players: team.map((r) => r.player.id),
  });
  const result = show && ready ? evaluate(rules, start.data, last.data, []) : undefined;
  const score = result
    ? points(result.scores, contribution.parse({ captain, players: ids }), rules.captain)
    : undefined;
  return (
    <section className="fm-card fm-stack">
      <div>
        <small>
          {start.day} – {last.day} · {last.data.league}
        </small>
        <h2>{t.practiceManager}</h2>
        {periods}
      </div>
      <p>
        {t.game5Players} {t.captain} × {rules.captain} · {t.goals} × {rules.weights.goals} · {t.assists} ×{' '}
        {rules.weights.assists} · {t.appearances} × {rules.weights.appearances}
      </p>
      {result ? (
        <div role="status">
          <h3>
            {score} {t.points}
          </h3>
          {result.scores.map(({ id, score }) => {
            const row = team.find((r) => r.player.id === id)!;
            const bonus = id === captain ? rules.captain : 1;
            return (
              <div className="fm-line" key={id}>
                <strong>
                  {row.player.name} {id === captain ? '(×' + bonus + ')' : ''}
                </strong>
                <span>
                  {row.stats.goals} {t.goals} · {row.stats.assists} {t.assists} · {row.stats.appearances}{' '}
                  {t.appearances}
                </span>
                <strong>
                  {score * bonus} {t.points}
                </strong>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="fm-grid fm-choices">
            {candidates.map(({ player: p }) => (
              <label className="fm-check" key={p.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(p.id)}
                  disabled={ids.length >= 5 && !ids.includes(p.id)}
                  onChange={() => {
                    if (p.id === captain) choose('');
                    pick(ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id]);
                  }}
                />
                <Face player={p} frame={last} />
                {p.name} · {p.position} #{p.id}
              </label>
            ))}
          </div>
          <label>
            {t.captain} · {ids.length}/5
            <select value={captain} onChange={(e) => choose(e.target.value)}>
              <option value="">–</option>
              {team.map(({ player: p }) => (
                <option key={p.id} value={p.id}>
                  {p.name} · #{p.id}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="fm-row">
        <button type="button" className="btn primary" disabled={!ready} onClick={() => reveal(!show)}>
          {show ? t.back : t.labelViewResults}
        </button>
      </div>
    </section>
  );
}
