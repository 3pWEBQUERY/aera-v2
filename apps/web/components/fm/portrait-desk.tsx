import { useState, type ReactNode } from 'react';
import {
  careerMetrics,
  maxPortraitRules,
  portraitMetrics,
  portraitScopes,
  portraitStyle,
  positionUnit,
  resolvePortraits,
  type Frame,
  type PortraitRule,
  type PortraitStyle,
} from '@aera/core/fm';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { foldName } from '@/lib/fm-analysis';
import { formatNumber, metricName, PlayerKit, serial, sourceName } from './player-print';
import { demoTile, PortraitImage, textureUrl } from './photography';

const blank = portraitStyle.parse({});
const milestones: PortraitRule[] = [
  { scope: 'clubLeague', metric: 'appearances', minimum: 500, background: 'blue' },
  { scope: 'clubLeague', metric: 'appearances', minimum: 300, background: 'gold' },
  { scope: 'clubLeague', metric: 'appearances', minimum: 200, background: 'silver' },
  { scope: 'clubLeague', metric: 'appearances', minimum: 100, background: 'bronze' },
];
const season: PortraitRule[] = [
  { scope: 'season', metric: 'goals', minimum: 10, background: 'red' },
  { scope: 'season', metric: 'assists', minimum: 8, background: 'blue' },
  { scope: 'season', metric: 'appearances', minimum: 25, background: 'gold' },
  { scope: 'season', metric: 'appearances', minimum: 10, background: 'silver' },
  { scope: 'season', metric: 'appearances', minimum: 1, background: 'bronze' },
];

function Swatch({ id }: { id: string }) {
  const url = textureUrl(id);
  return (
    <span
      className="fm-swatch"
      aria-hidden="true"
      style={url ? { backgroundImage: 'url("' + url + '")' } : undefined}
    />
  );
}

export function PortraitDesk({
  f,
  demo,
  photos,
  value = blank,
  change,
  busy,
  separate,
  upload,
}: {
  f: Frame;
  demo: boolean;
  photos: Map<string, string>;
  value?: PortraitStyle;
  change: (value: PortraitStyle) => void;
  busy: boolean;
  separate: boolean;
  upload: ReactNode;
}) {
  const { fm: t } = useMessages();
  const [query, search] = useState('');
  const [selected, choose] = useState('');
  const [limit, show] = useState(36);
  const { base, custom, overrides, rules } = value;
  const patch = (fields: Partial<PortraitStyle>) => change({ ...value, ...fields });
  const picks = new Map([
    ['none', t.finishNone],
    ['blue', t.finishBlue],
    ['bronze', t.finishBronze],
    ['silver', t.finishSilver],
    ['gold', t.finishGold],
    ['red', t.finishRed],
    ...custom.map((id, i) => [id, t.finishCustom + ' ' + (i + 1)] as const),
  ]);
  const options = [...picks].map(([id, label]) => (
    <option key={id} value={id}>
      {label}
    </option>
  ));
  const used = new Set([base, ...rules.map((r) => r.background), ...overrides.map((o) => o.background)]);
  const results = resolvePortraits(f.data, value);
  const counts = rules.map(() => 0);
  for (const r of results.values()) if (r.rule != null) counts[r.rule]!++;
  const roster = f.data.players;
  const term = foldName(query);
  const found = roster.filter((p) =>
    foldName([p.name, p.id, p.identity, p.position].join(' ')).includes(term),
  );
  const player = found.find((p) => p.id === selected) ?? found.find((p) => photos.has(p.id)) ?? found[0];
  const choice = player && results.get(player.id);
  const applied = choice?.rule == null ? undefined : rules[choice.rule];
  const scopeName = (k: PortraitRule['scope']) =>
    k === 'season' ? t.finishSource : k === 'clubLeague' ? t.finishTeam : sourceName(k, t);
  function update(i: number, fields: Partial<PortraitRule>) {
    const next = rules.map((r, n) => (n === i ? { ...r, ...fields } : r));
    patch({ rules: next });
  }
  function move(i: number, offset: number) {
    const next = [...rules];
    next.splice(i + offset, 0, ...next.splice(i, 1));
    patch({ rules: next });
  }
  function assign(player: string, background: string) {
    const rest = overrides.filter((o) => o.player !== player);
    if (background) rest.push({ player, background });
    patch({ overrides: rest });
    choose(player);
  }
  const presets = (
    <div className="fm-row fm-look-presets">
      <button type="button" className="btn" onClick={() => patch({ rules: season })}>
        <Swatch id="red" />
        {t.finishSeason}
      </button>
      <button type="button" className="btn" onClick={() => patch({ rules: milestones })}>
        <Swatch id="gold" />
        {t.finishTier} · 100 / 200 / 300 / 500
      </button>
    </div>
  );
  const content = (
    <fieldset className="fm-portrait-desk fm-stack" disabled={busy}>
      <div className="fm-line">
        <h3>{t.portraitBackgrounds}</h3>
        <label className="fm-check">
          <input
            type="checkbox"
            checked={value.hidden}
            onChange={(e) => patch({ hidden: e.target.checked })}
          />
          {t.finishOff}
        </label>
      </div>
      {!value.hidden && (
        <>
          <div className="fm-look-grid">
            <div className="fm-stack">
              {player && choice ? (
                <div className="fm-look-hero" data-unit={positionUnit(player)}>
                  <div className="fm-look-print">
                    <PortraitImage
                      name={player.name}
                      src={photos.get(player.id)}
                      tile={demo ? demoTile(player) : -1}
                      background={choice.background}
                      fallback={<PlayerKit name={player.name} />}
                    />
                  </div>
                  <div aria-live="polite">
                    <small>
                      {t.preview} · {f.season} · {player.position}
                    </small>
                    <strong>{player.name}</strong>
                    <span>{picks.get(choice.background)}</span>
                    <p>
                      {applied && choice.rule != null
                        ? t.finishRule +
                          ' ' +
                          (choice.rule + 1) +
                          ' · ' +
                          formatNumber(choice.value, t) +
                          ' ' +
                          metricName(applied.metric, t) +
                          ' · ' +
                          scopeName(applied.scope)
                        : choice.origin === 'manual'
                          ? t.finishFixed
                          : t.finishBase}
                    </p>
                  </div>
                </div>
              ) : (
                <p>{t.noResults}</p>
              )}
              <label className="fm-field">
                <span>
                  {t.finishOverride}
                  {player && ' · ' + player.name}
                </span>
                <select
                  aria-label={t.finishOverride}
                  disabled={!player}
                  value={choice?.origin === 'manual' ? choice.background : ''}
                  onChange={(e) => player && assign(player.id, e.target.value)}
                >
                  <option value="">{t.finishAuto}</option>
                  {options}
                </select>
              </label>
            </div>
            <div className="fm-look-search">
              <input
                type="search"
                aria-label={t.finishPlayer}
                placeholder={t.finishPlayer}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  show(36);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
              />
              <div className="fm-look-list" role="group" aria-label={t.squad}>
                {found.slice(0, limit).map((p) => {
                  const r = results.get(p.id)!;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => choose(p.id)}
                      data-unit={positionUnit(p)}
                      aria-pressed={p.id === player?.id}
                    >
                      <PortraitImage
                        name={p.name}
                        src={photos.get(p.id)}
                        tile={demo ? demoTile(p) : -1}
                        background={r.background}
                        fallback={<PlayerKit name={p.name} />}
                      />
                      <span>
                        <b>{p.name}</b>
                        <small>
                          {p.position} · #{p.id}
                        </small>
                      </span>
                      <small>
                        {picks.get(r.background)}
                        {r.origin === 'manual' ? ' · ' + t.finishFixed : ''}
                      </small>
                    </button>
                  );
                })}
                {found.length > limit && (
                  <button type="button" className="btn small" onClick={() => show(limit + 36)}>
                    + {Math.min(36, found.length - limit)}
                  </button>
                )}
              </div>
              <small>
                {found.length} / {roster.length} · {t.finishFixed} {overrides.length}
              </small>
            </div>
          </div>
          <section className="fm-stack fm-look-palette">
            <strong>{t.finishBase}</strong>
            <div className="fm-look-picks" role="group" aria-label={t.finishBase}>
              {[...picks].map(([id, label]) => (
                <button type="button" key={id} aria-pressed={base === id} onClick={() => patch({ base: id })}>
                  <Swatch id={id} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="fm-row">
              {upload}
              <small>{t.rightsFM} PNG · JPEG · WebP · 15 MB</small>
            </div>
            {custom.length > 0 && (
              <div className="fm-row">
                {custom.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className="btn small"
                    disabled={used.has(id)}
                    onClick={() => patch({ custom: custom.filter((c) => c !== id) })}
                  >
                    {picks.get(id)} · {used.has(id) ? t.finishInUse : t.remove}
                  </button>
                ))}
              </div>
            )}
          </section>
          <section className="fm-stack fm-look-rules">
            <div>
              <h3>{t.finishRules}</h3>
              <p>{t.finishHelp}</p>
            </div>
            {rules.length ? (
              <details className="fm-inset">
                <summary>{t.finishReplace}</summary>
                {presets}
              </details>
            ) : (
              presets
            )}
            {rules.map((r, i) => {
              const fractional = ['rating', 'expectedGoals', 'expectedAssists', 'distanceKm'].includes(
                r.metric,
              );
              const metrics = r.scope === 'clubLeague' ? careerMetrics : portraitMetrics;
              return (
                <div className="fm-look-rule" key={i} role="group" aria-label={t.finishRule + ' ' + (i + 1)}>
                  <div className="fm-line">
                    <div className="fm-row">
                      <Swatch id={r.background} />
                      <strong>
                        {t.finishRule} {serial(i)}
                      </strong>
                      <small>
                        {t.finishUsage} · {counts[i]}
                      </small>
                    </div>
                    <div className="fm-row">
                      <button
                        type="button"
                        className="btn small"
                        aria-label={t.finishUp}
                        title={t.finishUp}
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        aria-label={t.finishDown}
                        title={t.finishDown}
                        disabled={i === rules.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        aria-label={t.remove}
                        title={t.remove}
                        onClick={() => patch({ rules: rules.filter((_, n) => n !== i) })}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="fm-look-condition">
                    <label className="fm-field">
                      <span>{t.competition}</span>
                      <select
                        value={r.scope}
                        onChange={(e) => {
                          const scope = e.target.value as PortraitRule['scope'];
                          update(
                            i,
                            scope === 'clubLeague' && !careerMetrics.some((k) => k === r.metric)
                              ? { scope, metric: 'appearances', minimum: 100 }
                              : { scope },
                          );
                        }}
                      >
                        {portraitScopes.map((k) => (
                          <option key={k} value={k}>
                            {scopeName(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="fm-field">
                      <span>{t.metric}</span>
                      <select
                        value={r.metric}
                        onChange={(e) => {
                          const metric = e.target.value as PortraitRule['metric'];
                          update(i, {
                            metric,
                            minimum: metric === 'rating' ? 7 : Math.max(1, Math.ceil(r.minimum)),
                          });
                        }}
                      >
                        {metrics.map((k) => (
                          <option key={k} value={k}>
                            {metricName(k, t)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="fm-field">
                      <span>{t.finishMinimum}</span>
                      <input
                        type="number"
                        inputMode={fractional ? 'decimal' : 'numeric'}
                        required
                        min={fractional ? 0.01 : 1}
                        step={fractional ? 0.01 : 1}
                        max={r.metric === 'rating' ? 10 : 1000000}
                        value={r.minimum || ''}
                        onChange={(e) => update(i, { minimum: Number(e.target.value) })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.preventDefault();
                        }}
                      />
                    </label>
                    <label className="fm-field">
                      <span>{t.finishResult}</span>
                      <select
                        value={r.background}
                        onChange={(e) => update(i, { background: e.target.value })}
                      >
                        {options}
                      </select>
                    </label>
                  </div>
                </div>
              );
            })}
            <div className="fm-row">
              <button
                type="button"
                className="btn small"
                disabled={rules.length >= maxPortraitRules}
                onClick={() =>
                  patch({
                    rules: [
                      ...rules,
                      { scope: 'season', metric: 'appearances', minimum: 10, background: 'gold' },
                    ],
                  })
                }
              >
                <Icon name="plus" size={15} />
                {t.finishAdd}
              </button>
              <small>
                {rules.length} / {maxPortraitRules}
              </small>
            </div>
            <small>{t.finishNote}</small>
          </section>
        </>
      )}
      <label className="fm-check">
        <input type="checkbox" checked={value.carry} onChange={(e) => patch({ carry: e.target.checked })} />
        {t.finishCarry}
      </label>
    </fieldset>
  );
  return separate ? (
    content
  ) : (
    <details className="fm-inset">
      <summary>{t.portraitBackgrounds}</summary>
      {content}
    </details>
  );
}
