'use client';
import { useEffect, useRef, useState } from 'react';
import {
  builds,
  seasonDetails,
  snapshot,
  datasets,
  entityTypes,
  entityNames,
  type EntityType,
  changes,
  remap,
  type Snapshot,
  type Frame,
  type Round,
} from '@aera/core/fm';
import { metricName, sourceName } from './player-print';
import { scorebook } from '@/lib/fm-scorebook';
import { useMessages } from '../i18n';
import { Field, Check, field, form, clubName, options, exportJson, local, type Send } from './common';

type Directory = {
  values(): AsyncIterableIterator<{ kind: string; name: string; getFile: () => Promise<File> }>;
};
type Choice = [string, string];
type Packet = {
  packet?: Snapshot;
  catalogue?: Choice[];
  managers?: [string, string, string][];
  progress?: number;
  error?: string;
};
type Job = { source: File; data?: Snapshot; catalogue: Choice[]; managers: [string, string, string][] };
function prepare(s: Snapshot, include: Set<string>) {
  const out = structuredClone(s);
  for (const k of datasets)
    if (!include.has(k)) {
      out[k] = [];
      out.coverage[k] = 'excluded';
    }
  if (!include.has('players')) {
    out.stats = [];
    out.history = [];
    out.transfers = [];
    out.honours = out.honours.filter((h) => !h.player);
    out.matches = out.matches.map((m) => ({ ...m, events: [], performances: [] }));
  }
  for (const p of out.players) {
    if (!include.has('wage')) delete p.wage;
    if (!include.has('value')) delete p.value;
    if (!include.has('attributes')) delete p.attributes;
  }
  if (!include.has('value')) for (const t of out.transfers) delete t.fee;
  if (!include.has('seasonDetails'))
    for (const row of out.stats) for (const field of seasonDetails) delete row[field];
  return out;
}

export function Importer({
  book,
  frames = [],
  rounds = [],
  send,
}: {
  book?: string;
  frames?: Frame[];
  rounds?: Round[];
  send: Send;
}) {
  const { fm: t } = useMessages();
  const issues: Record<string, string> = {
    runtime: t.importLocalReaderUnavailableReloadAfter,
    build: t.importUnknownBuildThisSaveStays,
    file: t.importUnreadableFileLetTheGame,
    schema: t.importUnreadableSchemaCheckTheVersion,
    size: t.importFileTooLargeChooseA,
    world: t.importChooseAClubFirst,
  };
  const sources = {
    read: t.readSource,
    partial: t.partialSource,
    missing: t.missing,
    excluded: t.excludedSource,
    editorial: t.editedSource,
  };
  const labels = {
    players: t.importPlayers,
    stats: t.importSeasonStats,
    history: t.importPreviousSeasons,
    matches: t.importMatches,
    tables: t.importTables,
    clubs: t.importClubs,
    transfers: t.importTransfers,
    finances: t.importFinances,
    honours: t.importTitles,
  };

  const [progress, setProgress] = useState(0),
    [jobs, setJobs] = useState<Job[]>([]),
    [error, setError] = useState(''),
    [watch, setWatch] = useState(false);
  const worker = useRef<Worker | null>(null),
    queue = useRef<{ file: File; clubs?: string }[]>([]),
    timer = useRef(0),
    watchId = useRef(0),
    picker = useRef<HTMLInputElement>(null);
  const job = jobs[0];
  const [include, setInclude] = useState(
    new Set<string>([...datasets.filter((k) => k !== 'finances'), 'seasonDetails']),
  );
  const extra = seasonDetails.filter((k) => job?.data?.stats.some((row) => row[k] != null));
  const [entity, chooseEntity] = useState<EntityType>('player');
  const [correct, setCorrect] = useState(''),
    [world, setWorld] = useState(''),
    [folder, setFolder] = useState(false);
  const data = job?.data ? prepare(job.data, include) : null;
  const previous = frames.filter((f) => !f.withdrawn_at && f.day <= (data?.day ?? '')).at(-1);
  const diff = data && changes(previous?.data, data);
  const last = frames.filter((f) => !f.withdrawn_at).at(-1);
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    queue.current = [];
    setProgress(0);
  }
  function stop() {
    watchId.current++;
    window.clearInterval(timer.current);
    timer.current = 0;
    setWatch(false);
  }
  useEffect(() => {
    setFolder('showDirectoryPicker' in window);
    return () => {
      watchId.current++;
      worker.current?.terminate();
      window.clearInterval(timer.current);
    };
  }, []);
  function run() {
    if (worker.current) return;
    const next = queue.current.shift();
    if (!next) {
      setProgress(0);
      return;
    }
    const { file, clubs } = next;
    const w = new Worker('/fm-reader/import.js?v=2', { type: 'module' });
    worker.current = w;
    setProgress(1);
    const finish = () => {
      w.terminate();
      worker.current = null;
      run();
    };
    w.onerror = (e) => {
      e.preventDefault();
      if (worker.current !== w) return;
      setError(issues.runtime!);
      finish();
    };
    w.onmessage = ({ data: p }: { data: Packet }) => {
      if (worker.current !== w) return;
      if (p.progress) {
        setProgress(p.progress);
        return;
      }
      const parsed = snapshot.safeParse(p.packet);
      if (p.error) setError(issues[p.error] ?? issues.file!);
      else if (!parsed.success && !p.packet && p.catalogue?.length)
        setJobs((list) => [...list, { source: file, catalogue: p.catalogue!, managers: [] }]);
      else if (
        !parsed.success &&
        /\.fm$/i.test(file.name) &&
        parsed.error.issues.some((issue) => issue.code === 'unrecognized_keys' && issue.path[0] === 'stats')
      )
        setError(t.importRefreshSeasonStats);
      else if (!parsed.success)
        setError(
          issues.schema +
            ' ' +
            parsed.error.issues
              .slice(0, 3)
              .map((i) => i.path.join('.'))
              .join(', '),
        );
      else
        setJobs((list) => [
          ...list,
          { source: file, data: parsed.data, catalogue: p.catalogue ?? [], managers: p.managers ?? [] },
        ]);
      finish();
    };
    // A Studio tab can outlive a deployment. Only request fields this snapshot schema understands.
    w.postMessage({ file, builds, wanted: clubs, seasonDetails });
  }
  function add(files: FileList | File[], clubs?: string) {
    setError('');
    queue.current.push(
      ...Array.from(files)
        .slice(0, 24)
        .map((file) => ({ file, clubs })),
    );
    run();
  }
  async function observe() {
    stop();
    const id = watchId.current;
    try {
      const dir = await (
        window as unknown as { showDirectoryPicker: (opts: object) => Promise<Directory> }
      ).showDirectoryPicker({ mode: 'read' });
      const seen = new Map<string, string>(),
        sent = new Map<string, string>();
      let busy = false;
      if (id !== watchId.current) return;
      setWatch(true);
      const scan = async () => {
        if (busy || id !== watchId.current) return;
        busy = true;
        try {
          for await (const item of dir.values()) {
            if (item.kind !== 'file' || !item.name.toLowerCase().endsWith('.fm')) continue;
            const f = await item.getFile(),
              sig = f.lastModified + '-' + f.size;
            if (id !== watchId.current) return;
            if (
              f.size &&
              Date.now() - f.lastModified > 10000 &&
              seen.get(item.name) === sig &&
              sent.get(item.name) !== sig &&
              timer.current &&
              queue.current.length < 24
            ) {
              sent.set(item.name, sig);
              add([f]);
            }
            seen.set(item.name, sig);
          }
        } catch {
          if (id !== watchId.current) return;
          stop();
          setError(issues.file!);
        } finally {
          busy = false;
        }
      };
      timer.current = window.setInterval(scan, 7000);
      void scan();
    } catch {
      if (id === watchId.current) stop();
    }
  }
  function drop() {
    setJobs((list) => list.slice(1));
    setCorrect('');
    setWorld('');
  }
  const sendPacket = async (f: FormData) => {
    if (!data || !job) return;
    const packet = {
      ...data,
      season: field(f, 'season'),
      team: field(f, 'team'),
      league: field(f, 'league'),
      world: field(f, 'world'),
      manager: field(f, 'manager'),
      station: field(f, 'station') || undefined,
    };
    if (!snapshot.safeParse(packet).success) {
      setError(issues.schema!);
      return;
    }
    if (new Blob([JSON.stringify(packet)]).size > 4000000) {
      setError(issues.size!);
      return;
    }
    const result = await send(
      book
        ? {
            op: 'import',
            book,
            packet,
            episode: Number(f.get('episode')),
            confirm: true,
            correct: correct || undefined,
            reason: field(f, 'reason'),
            identity: f.getAll('identity'),
          }
        : { op: 'personal', packet },
    );
    if (result) drop();
  };
  return (
    <div className="fm-stack">
      {last && (
        <p>
          {t.date} <strong>{last.day}</strong> {t.importImport} {local(last.imported_at, t.intl)}
        </p>
      )}
      <section
        className="fm-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <strong>FM26 / FM27</strong>
        <p>{t.local} .fm ≤ 512 MB · .json ≤ 4 MB</p>
        <input
          hidden
          ref={picker}
          type="file"
          multiple
          accept=".fm,.json"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="fm-row">
          <button type="button" className="btn primary" onClick={() => picker.current?.click()}>
            {t.choose}
          </button>
          {folder && (
            <button className="btn" type="button" onClick={watch ? stop : observe}>
              {watch ? t.stopFolder : t.selectFolder}
            </button>
          )}
        </div>
        {progress > 0 && (
          <div className="fm-row">
            <progress value={progress} max={100} aria-label="Import" />
            {progress}%
            <button className="btn small" onClick={cancel}>
              {t.cancel}
            </button>
          </div>
        )}
      </section>
      {error && (
        <p className="fm-alert" role="alert">
          {error}
        </p>
      )}
      {job && (
        <article className="fm-card fm-stack" key={job.source.lastModified + '-' + jobs.length}>
          <div className="fm-row">
            <h2>
              {t.preview} · {jobs.length}
            </h2>
            <button className="btn small" type="button" onClick={drop}>
              {t.cancel}
            </button>
          </div>
          {!!job.catalogue.length && (
            <details open={!data}>
              <summary>{t.importSelectClubsAndManagers}</summary>
              <form
                onSubmit={form((f) => {
                  const main = field(f, 'main');
                  const selected = [...new Set([main, ...f.getAll('clubs')].filter(Boolean))].join(',');
                  if (selected) {
                    drop();
                    add([job.source], selected);
                  }
                })}
              >
                <Field
                  name="main"
                  label={t.club}
                  options={job.catalogue.map(([id, n]) => [id, n + ' · ' + id] as const)}
                  initial={data?.club}
                />
                <label>
                  {t.importClubs}{' '}
                  <select multiple name="clubs">
                    {job.catalogue.map(([id, n]) => (
                      <option key={id} value={id}>
                        {n} · {id}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn">{t.select}</button>
              </form>
            </details>
          )}
          {data && diff && (
            <form className="fm-stack" onSubmit={form(sendPacket)}>
              <p>
                {data.game} · {data.build} {t.importSchema} {data.schema} · {data.parser} · {data.day}
              </p>
              <h3>
                {clubName(data)} · {data.manager || '–'}
              </h3>
              {!book && <QuickView data={data} />}
              {job.managers.map(([id, n, m]) => (
                <p key={id}>
                  {n} · {m || '–'}
                </p>
              ))}
              <div className="fm-grid">
                <Field name="world" label={t.importGameWorld} hint={t.importCreateAnotherMagazineForAn}>
                  <input
                    required
                    pattern="[A-Za-z0-9._\-]{1,64}"
                    name="world"
                    value={world || (data.world === 'unconfirmed' ? '' : data.world)}
                    readOnly={data.world !== 'unconfirmed'}
                    onChange={(e) => setWorld(e.target.value)}
                  />
                </Field>
                <Field name="season" label={t.season} initial={data.season} required />
                <Field name="manager" label={t.trainer} initial={data.manager} />
                <Field
                  name="station"
                  label={t.importSpellID}
                  initial={
                    data.station ??
                    (previous?.data.club === data.club && previous.data.manager === data.manager
                      ? previous.data.station
                      : '')
                  }
                />
                <Field
                  key={data.team}
                  name="team"
                  label={t.importFirstTeamID}
                  initial={data.team}
                  required
                  hint={[...new Set(data.players.map((p) => p.team))].join(' · ')}
                />
                <Field
                  name="league"
                  label={t.importLeague}
                  initial={data.league}
                  hint={[...new Set(data.tables.map((p) => p.competition))].join(' · ')}
                />
                {book && (
                  <Field
                    type="number"
                    name="episode"
                    min={1}
                    initial={
                      correct ? frames.find((f) => f.id === correct)?.episode : (last?.episode ?? 0) + 1
                    }
                    label={t.episode}
                    key={correct}
                    required
                  />
                )}
              </div>
              <fieldset>
                <legend>{t.importAllowTheseFieldsToBe}</legend>
                <div className="fm-grid">
                  {[...datasets, 'attributes', 'wage', 'value'].map((k) => (
                    <label className="fm-check" key={k}>
                      <input
                        type="checkbox"
                        checked={include.has(k)}
                        onChange={() =>
                          setInclude((old) => {
                            const v = new Set(old);
                            if (v.has(k)) v.delete(k);
                            else v.add(k);
                            return v;
                          })
                        }
                      />
                      {k === 'value'
                        ? t.importMarketValuesAndFees
                        : k === 'wage'
                          ? t.wages
                          : k === 'attributes'
                            ? t.attributes
                            : labels[k as keyof typeof labels] +
                              ' · ' +
                              job.data![k as keyof typeof labels].length +
                              ' · ' +
                              sources[data.coverage[k as keyof typeof labels] ?? 'missing']}
                    </label>
                  ))}
                </div>
                {!!extra.length && include.has('stats') && include.has('players') && (
                  <label className="fm-check">
                    <input
                      type="checkbox"
                      checked={include.has('seasonDetails')}
                      onChange={(e) => {
                        const next = new Set(include);
                        if (e.target.checked) next.add('seasonDetails');
                        else next.delete('seasonDetails');
                        setInclude(next);
                      }}
                    />
                    <span>
                      {t.seasonMoreFM} · {extra.length}
                      <br />
                      <small>{extra.map((k) => metricName(k, t)).join(' · ')}</small>
                    </span>
                  </label>
                )}
              </fieldset>
              <p>
                {t.importSince} {previous?.day ?? t.sponsorStart} · +{diff.added} {t.importPlayersLabel}{' '}
                {diff.missing} {t.importNoLongerListed}
                {diff.matches} {t.importMatches}{' '}
              </p>
              {last && data.day <= last.day && (
                <p className="fm-alert">{t.importSameOrEarlierDateConfirm} </p>
              )}
              {diff.conflicts.map((id) => (
                <div key={id}>
                  <Check
                    name="identity"
                    value={id}
                    required
                    label={
                      t.importIdentityChecked +
                      ' ' +
                      id +
                      ' · ' +
                      previous?.data.players.find((p) => p.id === id)?.name +
                      ' → ' +
                      data.players.find((p) => p.id === id)?.name
                    }
                  />
                </div>
              ))}
              {diff.references.map(({ from, to, value }) => (
                <Check
                  key={value}
                  name="identity"
                  value={value}
                  required
                  label={value + ' · ' + from + ' → ' + to}
                />
              ))}
              <details>
                <summary>{t.assignId}</summary>
                <div className="fm-row">
                  <label>
                    {t.typeId}
                    <select value={entity} onChange={(e) => chooseEntity(e.target.value as EntityType)}>
                      {entityTypes.map((kind) => (
                        <option value={kind} key={kind}>
                          {t[kind]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field
                    key={entity}
                    name="sourceId"
                    label={t.sourceId}
                    options={Array.from(
                      entityNames(data, entity),
                      ([id, title]) => [id, title + ' · ' + id] as const,
                    )}
                  />
                  <label>
                    {t.targetId}
                    <input key={entity} name="to" list="fm-old-keys" autoComplete="off" />
                  </label>
                  <datalist id="fm-old-keys">
                    {previous &&
                      Array.from(entityNames(previous.data, entity), ([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                  </datalist>
                  <button
                    type="button"
                    className="btn"
                    onClick={(e) => {
                      const f = new FormData(e.currentTarget.form!);
                      try {
                        const copy = remap(job.data!, field(f, 'sourceId'), field(f, 'to'), entity);
                        setError('');
                        setJobs([{ ...job, data: copy }, ...jobs.slice(1)]);
                      } catch {
                        setError(t.importIDTakenOrInvalid);
                      }
                    }}
                  >
                    {t.save}
                  </button>
                </div>
              </details>
              {book && (
                <>
                  <Field label={t.importAssignment} name="correct">
                    <select name="correct" value={correct} onChange={(e) => setCorrect(e.target.value)}>
                      <option value="">{t.importSeparateCheckpoint}</option>
                      {options(
                        frames.filter((f) => f.release_at && !f.withdrawn_at && f.day === data.day),
                      ).map(([v, l]) => (
                        <option value={v} key={v}>
                          {t.importCorrection} {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {correct && (
                    <>
                      <Field name="reason" label={t.reason} required />
                      <p>
                        {t.importAffectedRounds}{' '}
                        {rounds
                          .filter((r) => [r.snapshot_id, r.resolved_id].includes(correct))
                          .map((r) => r.rules.title)
                          .join(', ') || '–'}
                      </p>
                    </>
                  )}
                </>
              )}
              <details>
                <summary>{t.packet}</summary>
                <pre>{JSON.stringify(data, null, 2)}</pre>
              </details>
              <Check
                name="ok"
                required
                label={book ? t.importCareerAndTimelineConfirmedSave : t.importSaveToMyAccountAnd}
              />
              <div className="fm-row">
                <button className="btn primary">{book ? t.saveDraft : t.save}</button>
                <button type="button" className="btn" onClick={() => exportJson(data)}>
                  JSON ↓
                </button>
              </div>
            </form>
          )}
        </article>
      )}
    </div>
  );
}

// Render the selected local fields directly. Filtering and exploration never call an API.
export function QuickView({ data }: { data: Snapshot }) {
  const { fm: t } = useMessages();
  const [filter, setFilter] = useState('');
  const names = data.players.filter((p) =>
    (p.name + ' ' + p.position + ' ' + p.id).toLowerCase().includes(filter.toLowerCase()),
  );
  const stats = scorebook(data);
  const table = data.tables.find((r) => r.team === data.team && r.competition === data.league);
  const last = data.matches
    .filter((m) => m.homeGoals !== undefined && (m.homeId === data.team || m.awayId === data.team))
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 5);
  return (
    <section className="fm-stack" data-fm-quick-view="">
      <p>
        {data.season} · {data.league || '–'}{' '}
        {table && (
          <>
            · #{table.position} · {table.points} {t.points}
          </>
        )}
      </p>
      {last.map((m) => (
        <div key={m.id} className="fm-line">
          <span>
            {m.day} · {m.home}
          </span>
          <strong>
            {m.homeGoals} : {m.awayGoals}
          </strong>
          <span>{m.away}</span>
        </div>
      ))}
      <label>
        {t.squad} · {names.length} / {data.players.length}
        <input
          type="search"
          placeholder={t.search}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
      </label>
      {names.length > 0 ? (
        <div className="fm-table" role="region" aria-label={t.squad} tabIndex={0}>
          <table>
            <caption>
              {t.seasonStatsFM} · {data.day}
            </caption>
            <thead>
              <tr>
                {[
                  t.player,
                  t.labelPosition,
                  t.competition,
                  t.appearances,
                  t.minutes,
                  t.goals,
                  t.assists,
                  t.rating,
                ].map((c) => (
                  <th scope="col" key={c}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {names.slice(0, 80).map((p) => {
                const r = stats.read(p.id);
                return (
                  <tr key={p.id}>
                    <th scope="row">
                      {p.name} · {p.id}
                    </th>
                    <td>{p.position ?? '–'}</td>
                    <td>{r ? sourceName(r.kind, t) : '–'}</td>
                    <td>{r?.appearances ?? '–'}</td>
                    <td>{r?.minutes ?? '–'}</td>
                    <td>{r?.goals ?? '–'}</td>
                    <td>{r?.assists ?? '–'}</td>
                    <td>{r?.rating ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {names.length > 80 && <small>1–80 / {names.length}</small>}
        </div>
      ) : (
        <p>{t.missing}</p>
      )}
    </section>
  );
}
