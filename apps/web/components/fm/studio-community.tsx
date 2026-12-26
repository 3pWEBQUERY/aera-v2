'use client';
import { useState } from 'react';
import { questions } from './quiz';
import { LocalTime, eventName } from './common';
import {
  milestoneIndex,
  positionUnits,
  metrics,
  type Book,
  type Studio,
  type Rules,
  type Frame,
  type Round,
} from '@aera/core/fm';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Check, Field, field, form, local, options, playerOptions, type Send } from './common';

type Props = { b: Book; s: Studio; send: Send };
export function Rounds({ b, s, send }: Props) {
  const { fm: t } = useMessages(),
    { data } = useArea();
  const [kind, setKind] = useState<Rules['kind']>('scouts'),
    [start, setStart] = useState(''),
    [summary, setSummary] = useState<object>();
  const [usePositions, byPosition] = useState(false);
  const frames = s.frames.filter(
    (f) => f.release_at && Date.parse(f.release_at) <= Date.now() && !f.withdrawn_at,
  );
  const f = frames.find((f) => f.id === start) ?? frames.at(-1),
    zone = data.user.time_zone,
    book = b.id;
  const make = (form: FormData) => {
    if (!f) return;
    const get = (key: string) => field(form, key) || undefined;
    const num = (key: string) => (get(key) ? Number(get(key)) : undefined);
    const at = (key: string) => get(key);
    const input = {
      kind,
      title: get('title'),
      terms: get('terms'),
      deadline: at('deadline'),
      zone,
      players: form.getAll('players'),
      team: get('team'),
      target: get('target'),
      metric: get('metric'),
      choices: get('choices')
        ?.split('\n')
        .map((v) => v.trim())
        .filter(Boolean),
      answer: num('answer') ? num('answer')! - 1 : undefined,
      quorum: num('quorum'),
      tie: get('tie'),
      binding: form.has('binding'),
      secret: form.has('secret'),
      members: form.has('members'),
      captain: num('bonus'),
      changes: num('changes'),
      positionWeights:
        kind === 'manager' && usePositions
          ? Object.fromEntries(
              positionUnits.map((role) => [
                role,
                Object.fromEntries(metrics.map((k) => [k, num(role + '.' + k)])),
              ]),
            )
          : undefined,
      weights: kind === 'manager' ? Object.fromEntries(metrics.map((k) => [k, num(k)])) : undefined,
      slots: num('slots'),
      limit: num('limit'),
      days: num('days'),
      allocation: get('allocation'),
      guaranteed: form.has('guaranteed'),
      start: at('start'),
      tier: get('tier'),
      product: get('product'),
      proposal: get('proposal'),
    };
    setSummary({ op: 'round', stand: f.id, book, input });
  };
  const [template, choose] = useState(0);
  const prompts = kind === 'quiz' && f ? questions(f, t, s.rules) : [];
  const sample = prompts[template] ?? prompts[0];
  const question = sample?.question ?? '';
  const choices = sample?.choices.join('\n') ?? '';
  return (
    <div className="fm-stack">
      {f ? (
        <form
          className="fm-card fm-stack"
          key={kind + f.id}
          onChange={() => setSummary(undefined)}
          onSubmit={form(make)}
        >
          <h2>{t.newRound}</h2>
          <div className="fm-grid">
            <Field name="kind" label={t.roundFormat}>
              <select value={kind} onChange={(e) => setKind(e.target.value as Rules['kind'])}>
                {(['scouts', 'manager', 'quiz', 'board', 'sponsor'] as const).map((k) => (
                  <option key={k} value={k}>
                    {t[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="startFrame" label={t.begin}>
              <select value={f.id} onChange={(e) => setStart(e.target.value)}>
                {options(frames).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {kind === 'quiz' && !!prompts.length && (
            <Field name="preset" label={t.quizTemplate}>
              <select
                value={prompts[template] ? template : 0}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {prompts.map((p, i) => (
                  <option key={i} value={i}>
                    {p.question}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field
            key={'title-' + template}
            name="title"
            required
            label={t.roundTitleOrQuestion}
            max={140}
            initial={kind === 'scouts' ? t.roundWhoWillPlayTheMost : kind === 'quiz' ? question : ''}
          />
          <LocalTime name="deadline" required zone={zone} label={t.roundDeadline} />
          {(kind === 'scouts' || kind === 'manager') && (
            <>
              <div className="fm-grid">
                <Field
                  name="team"
                  label={t.roundFirstTeam + ' ' + (f.data.league || t.missing)}
                  initial={f.data.team}
                  required
                />
                <Field name="target" type="date" label={t.target} required />
                {kind === 'scouts' && (
                  <Field
                    name="metric"
                    label={t.roundLeagueScoring}
                    options={metrics.map((k) => [k, t[k]] as const)}
                  />
                )}
              </div>
              {kind === 'manager' && (
                <div className="fm-grid">
                  {metrics.map((m, i) => (
                    <Field
                      key={m}
                      name={m}
                      label={t[m]}
                      type="number"
                      required
                      initial={[0, 5, 3, 1][i]}
                      min={0}
                    />
                  ))}
                  <Field
                    name="bonus"
                    label={t.roundCaptainMultiplier}
                    type="number"
                    min={1}
                    max={5}
                    initial={2}
                  />
                  <Field name="changes" label={t.labelChanges} type="number" min={0} initial={0} />
                  <label className="fm-check">
                    <input
                      type="checkbox"
                      checked={usePositions}
                      onChange={(ev) => byPosition(ev.target.checked)}
                    />
                    {t.positionWeights}
                  </label>
                  {usePositions &&
                    positionUnits.map((role, index) => (
                      <fieldset key={role} className="fm-stack">
                        <legend>
                          {role} · {t.roundLeagueScoring}
                        </legend>
                        {metrics.map((m, i) => (
                          <Field
                            key={m}
                            name={role + '.' + m}
                            type="number"
                            required
                            min={0}
                            max={1000000}
                            label={t[m]}
                            initial={i === 1 ? [10, 8, 6, 5][index] : [0, 5, 3, 1][i]}
                          />
                        ))}
                      </fieldset>
                    ))}
                </div>
              )}
              <p>{t.roundMissingOrConflictingDataBlocks} </p>
            </>
          )}
          {kind === 'sponsor' && (
            <div className="fm-grid">
              <Field name="slots" label={t.roundPlacesPerPlayer} type="number" min={1} initial={1} />
              <Field name="limit" label={t.roundPerFan} type="number" min={1} initial={1} />
              <Field name="days" label={t.roundDurationInDays} type="number" min={1} initial={90} />
              <LocalTime name="start" zone={zone} label={t.roundStart} />
              <Field
                name="allocation"
                label={t.roundAllocation}
                options={[
                  ['direct', t.roundDirectWithWaitingList],
                  ['application', t.roundByApplication],
                ]}
              />
              <Field
                name="tier"
                label={t.roundMemberBenefit}
                options={[
                  ['', '–'],
                  ...data.tiers.filter((i) => i.status === 'published').map((i) => [i.id, i.name] as const),
                ]}
              />
              <Check name="guaranteed" label={t.guaranteeOption} />
              <Field
                name="product"
                label={t.roundDedicatedFixedPriceProduct}
                options={[
                  ['', t.roundFree],
                  ...data.products
                    .filter((i) => i.status === 'published' && !i.goods)
                    .map((i) => [i.id, i.name] as const),
                ]}
              />
            </div>
          )}
          {['scouts', 'manager', 'sponsor'].includes(kind) && (
            <fieldset>
              <legend>
                {kind === 'scouts'
                  ? t.roundThreeProspects
                  : kind === 'manager'
                    ? t.roundPlayerPoolAtLeastFive
                    : t.roundYouthAndPlayers}
              </legend>
              {kind === 'sponsor' && (
                <label className="fm-field">
                  {t.classYear}
                  <select
                    defaultValue=""
                    onChange={(ev) => {
                      const year = ev.currentTarget.value;
                      const people = new Set(
                        f.data.players.filter((p) => p.born?.startsWith(year)).map((p) => p.id),
                      );
                      for (const input of ev.currentTarget.form!.querySelectorAll<HTMLInputElement>(
                        'input[name="players"]',
                      ))
                        input.checked = !!year && people.has(input.value);
                    }}
                  >
                    <option value="">–</option>
                    {[...new Set(f.data.players.flatMap((p) => (p.born ? [p.born.slice(0, 4)] : [])))]
                      .sort()
                      .reverse()
                      .map((year) => (
                        <option key={year}>{year}</option>
                      ))}
                  </select>
                </label>
              )}
              <div className="fm-grid fm-choices">
                {playerOptions(f.data.players).map(([k, n]) => (
                  <Check
                    key={k}
                    name="players"
                    value={k}
                    label={n}
                    initial={
                      kind === 'manager' &&
                      f.data.stats.some(
                        (v) => v.player === k && v.kind === 'league' && v.team === f.data.team,
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          )}
          {(kind === 'board' || kind === 'quiz') && (
            <Field
              key={'choices-' + template}
              name="choices"
              type="area"
              required
              label={t.roundOptionsOnePerLine}
              initial={kind === 'quiz' ? choices : t.labelYes + '\n' + t.labelNo}
            />
          )}
          {kind === 'quiz' && (
            <Field
              key={'answer-' + template}
              name="answer"
              label={t.roundCorrectAnswerLineNumber}
              type="number"
              min={1}
              initial={(sample?.answer ?? 0) + 1}
            />
          )}
          {kind === 'board' && (
            <>
              <div className="fm-grid">
                <Field name="quorum" label={t.roundMinimumTurnout} type="number" min={1} initial={1} />
                <Field
                  name="tie"
                  label={t.roundTie}
                  options={[
                    ['creator', t.gameCreatorDecides],
                    ['reject', t.gameRejected],
                    ['repeat', t.gameNewVote],
                  ]}
                />
                <Field
                  name="proposal"
                  label={t.labelMotion}
                  options={[
                    ['', '–'],
                    ...s.entries
                      .filter((e) => ['approved', 'watch'].includes(e.state))
                      .map((e) => [e.id, e.body.text] as const),
                  ]}
                />
              </div>
              <Check name="members" label={t.roundOnlyMembersActiveOnOpening} />
              <Check name="secret" label={t.gameSecret} initial />
              <Check name="binding" label={t.gameBinding} />
            </>
          )}
          <Field
            name="terms"
            type="area"
            label={kind === 'board' ? t.roundMeetingAndAgenda : t.roundRulesAndBenefits}
            initial={kind === 'sponsor' ? t.roundNoAutomaticRenewalSubjectTo : ''}
            required={kind === 'sponsor'}
          />
          <button className="btn">{t.preview}</button>
          {summary && (
            <section>
              <h3>{t.roundReviewRulesBeforeOpening}</h3>
              <pre>{JSON.stringify(summary, null, 2)}</pre>
              <button
                type="button"
                className="btn primary"
                onClick={async () => {
                  if (await send(summary)) setSummary(undefined);
                }}
              >
                {t.roundConfirmAndOpen}{' '}
              </button>
            </section>
          )}
        </form>
      ) : (
        <p className="fm-card">{t.roundPublishTheStartingSaveFirst}</p>
      )}
      {s.rounds.map((r) => (
        <Resolution key={r.id} r={r} frames={frames} {...{ b, s, send }} />
      ))}
      <form
        className="fm-card fm-stack"
        onSubmit={form((d) =>
          send({
            op: 'challenge',
            book,
            guest: field(d, 'guest'),
            rules: Object.fromEntries(
              ['title', 'day', 'season', 'game', 'metric', 'terms'].map((k) => [k, field(d, k)]),
            ),
          }),
        )}
      >
        <h2>{t.roundCreatorChallenge}</h2>
        <p>
          {t.roundMagazineID} {b.id}
        </p>
        <div className="fm-grid">
          <Field name="guest" label={t.roundOtherCreatorSMagazineID} required />
          <Field name="title" label={t.roundGoal} required />
          <Field name="game" label={t.roundVersion} options={['FM26', 'FM27']} initial={f?.data.game} />
          <Field name="season" label={t.season} required initial={f?.season} />
          <Field name="day" type="date" label={t.roundSharedDate} required />
          <Field
            name="metric"
            label={t.roundTable}
            options={[
              ['points', t.points],
              ['goals', t.goals],
              ['won', t.roundWins],
            ]}
          />
        </div>
        <Field
          name="terms"
          label={t.roundStartingConditionsPeriodAndPoints}
          type="area"
          initial={t.roundOnlyPublicTablesOnThe}
          required
        />
        <button className="btn">{t.roundInvite}</button>
        {s.challenges.map((c) => (
          <div key={c.id} className="fm-line">
            <strong>{c.rules.title}</strong> · {t[c.status as keyof typeof t] ?? c.status} · {c.rules.terms}
            <div className="fm-row">
              {c.guest_id === b.id && c.status === 'invited' && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => send({ op: 'respond', challenge: c.id, book, action: 'accepted' })}
                >
                  {t.roundAccept}{' '}
                </button>
              )}
              {c.status !== 'left' && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => send({ op: 'respond', challenge: c.id, book, action: 'left' })}
                >
                  {t.roundLeave}{' '}
                </button>
              )}
            </div>
          </div>
        ))}
      </form>
    </div>
  );
}
function Resolution({ s, b, r, send, frames }: { r: Round; frames: Frame[] } & Props) {
  const { fm: t } = useMessages();
  const [ready, set] = useState(false);
  const entries = s.entries.filter((e) => e.round_id === r.id && e.approval && e.body.quoted);
  const locked = Date.parse(r.rules.deadline) > Date.now();
  return (
    <form
      className="fm-card fm-stack"
      onChange={(e) => {
        if (e.target instanceof HTMLSelectElement && e.target.name === 'end') set(false);
      }}
      onSubmit={form(async (d) => {
        const v = await send({
          op: 'resolve',
          book: b.id,
          round: r.id,
          stand: field(d, 'end'),
          outcome: field(d, 'outcome'),
          video: field(d, 'video'),
          publish: ready,
          broadcast: ready && d.has('broadcast'),
          entry: field(d, 'entry') || undefined,
        });
        if (v) set(!ready);
      })}
    >
      <h3>{r.rules.title}</h3>
      <p>
        {local(r.rules.deadline, t.intl)} · {r.participants} {t.labelEntries}{' '}
      </p>
      {r.result && <pre>{JSON.stringify(r.result, null, 2)}</pre>}
      {!locked && !r.published_at && r.rules.kind !== 'sponsor' && (
        <>
          <Field
            name="end"
            label={t.labelEvidence}
            options={options(frames)}
            initial={r.resolved_id ?? frames.find((f) => f.day === r.rules.target)?.id ?? r.snapshot_id}
          />
          <Field name="outcome" label={t.labelDecisionActionOrReason} initial={r.result?.outcome} />
          <Field name="video" label="Video mit Zeitmarke" type="url" initial={r.result?.video} />
          {ready && (
            <>
              <Check name="broadcast" label={t.labelShowResultsOnceOnStream} />
              <Field
                name="entry"
                label={t.labelApprovedQuoteForOBS}
                options={[['', t.labelNoQuote], ...entries.map((e) => [e.id, e.body.text] as const)]}
              />
            </>
          )}
          <button className="btn primary">
            {ready ? t.labelPublishResults : t.labelPrivate + ' ' + t.preview}
          </button>
        </>
      )}
    </form>
  );
}
export function Moderation({ b, s, send }: Props) {
  const { fm: t } = useMessages();
  return (
    <div className="fm-stack">
      {!s.entries.length && !s.seats.length && (
        <p className="fm-card">{t.labelNoPendingEntriesOrApplications}</p>
      )}
      {s.seats.map((seat) => (
        <div key={seat.id} className="fm-card fm-row">
          <strong>{seat.player}</strong> · {t[seat.status as keyof typeof t] ?? seat.status} ·{' '}
          {local(seat.until_at, t.intl)}{' '}
          {['wait', 'application'].includes(seat.status) && (
            <button className="btn small" onClick={() => send({ op: 'allocate', book: b.id, seat: seat.id })}>
              {t.labelAllocatePlace}{' '}
            </button>
          )}
        </div>
      ))}
      {s.entries.map((e) => (
        <form
          key={e.id}
          className="fm-card fm-stack"
          onSubmit={form((d) =>
            send({
              op: 'moderate',
              book: b.id,
              entry: e.id,
              state: field(d, 'state'),
              target: field(d, 'target') || undefined,
              player: field(d, 'playerId') || undefined,
              note: field(d, 'note'),
              stand: field(d, 'stand') || undefined,
              video: field(d, 'video'),
            }),
          )}
        >
          <small>
            {e.kind} · {t[e.state as keyof typeof t] ?? e.state} · {local(e.created_at, t.intl)}
          </small>
          <strong>
            {e.body.name || '–'} {e.body.player}
          </strong>
          <p>{e.body.text}</p>
          {e.body.quoted && <p>{t.labelConsentToQuoteOnStream}</p>}
          <div className="fm-grid">
            <Field
              name="state"
              label={t.labelAction}
              options={[
                ['approved', t.labelApprove],
                ['hidden', t.labelHide],
                ['blocked', t.labelBlock],
                ['merged', t.labelMerge],
                ['watch', t.labelWatch],
                ['signed', t.labelSigned],
                ['implemented', t.labelImplemented],
                ['deferred', t.labelDeferred],
                ['declined', t.gameRejected],
              ]}
            />
            <Field
              name="stand"
              label={t.labelEvidence}
              options={[
                ['', '–'],
                ...s.index
                  .filter((f) => f.published)
                  .map((f) => [f.id, '#' + f.episode + ' · ' + f.day] as const),
              ]}
            />
          </div>
          {['proposal', 'legend', 'transfer'].includes(e.kind) && (
            <Field
              name="target"
              label={t.mergeTarget}
              options={[
                ['', '–'],
                ...s.entries
                  .filter(
                    (other) =>
                      other.id !== e.id &&
                      other.kind === e.kind &&
                      other.approval &&
                      other.state === 'approved',
                  )
                  .map((other) => [other.id, other.body.text.slice(0, 120)] as const),
              ]}
            />
          )}
          {e.kind === 'transfer' && !e.body.player && (
            <Field name="playerId" label={t.player + ' · ID'} max={64} />
          )}
          <Field name="note" label={t.labelReasonOrReference} />
          <Field name="video" label={t.videoTime} type="url" />
          <button className="btn">{t.save}</button>
        </form>
      ))}
    </div>
  );
}
export function StudioStream({ s, b, send }: Props) {
  const { fm: t } = useMessages();
  const [url, setUrl] = useState(''),
    [kind, setKind] = useState('table'),
    [selected, set] = useState('');
  const f = s.frames.find((f) => f.id === selected) ?? s.frames.at(-1),
    d = f?.data;
  const [template, pickTemplate] = useState(0);
  const [preview, show] = useState<{ key: string; title: string; text: string }>();
  const previewKey = [f?.id, kind, template].join('/');
  const proposals: string[] = [];
  if (d && f) {
    const own = new Map(d.players.filter((p) => p.team === d.team).map((p) => [p.id, p.name]));
    const games = d.matches
      .filter((m) => m.day <= f.day && (m.homeId === d.team || m.awayId === d.team))
      .sort((a, b) => b.day.localeCompare(a.day));
    if (kind === 'lineup')
      for (const m of games) {
        const starters = [
          ...new Set(m.events.filter((x) => x.type === 'start' && own.has(x.player)).map((x) => x.player)),
        ];
        if (starters.length === 11)
          proposals.push(
            m.day + ' · ' + m.home + ' – ' + m.away + ' · ' + starters.map((id) => own.get(id)).join(' · '),
          );
      }
    if (kind === 'table') {
      const leagues = new Map<string, typeof d.tables>();
      for (const row of d.tables) {
        const key = JSON.stringify([row.competitionId ?? row.competition, row.stage]);
        const rows = leagues.get(key) ?? [];
        rows.push(row);
        leagues.set(key, rows);
      }
      for (const rows of leagues.values())
        proposals.push(
          rows[0]!.competition +
            ' · ' +
            rows
              .sort((a, b) => a.position - b.position)
              .slice(0, 5)
              .map((v) => v.position + '. ' + v.name + ' · ' + v.points)
              .join(' / '),
        );
    }
    if (kind === 'recap')
      for (const m of games)
        if (m.homeGoals != null && m.awayGoals != null)
          proposals.push(m.day + ' · ' + m.home + ' ' + m.homeGoals + ' : ' + m.awayGoals + ' ' + m.away);
    if (kind === 'record') for (const h of d.honours) proposals.push(h.title);
    if (kind === 'transfer')
      for (const v of d.transfers)
        if (v.day <= f.day)
          proposals.push(
            v.day +
              ' · ' +
              (d.players.find((p) => p.id === v.player)?.name ?? v.player) +
              ' · ' +
              v.from +
              ' → ' +
              v.to,
          );
    if (kind === 'sponsor')
      for (const v of s.seats) {
        if (v.status === 'active' && s.rounds.some((r) => r.id === v.round_id && r.snapshot_id === f.id))
          proposals.push(
            t.streamSponsorship + ' · ' + (d.players.find((p) => p.id === v.player)?.name ?? v.player),
          );
      }
    if (kind === 'milestone') {
      const frames = s.frames.filter(
        (x) =>
          !x.withdrawn_at &&
          x.day <= f.day &&
          x.episode <= f.episode &&
          (x.id === f.id ||
            (!!x.release_at && Date.parse(x.release_at) <= Date.now() && x.lineage !== f.lineage)),
      );
      const grouped = milestoneIndex(frames);
      for (const player of d.players)
        for (const x of grouped.get(player.id) ?? [])
          if (x.frame === f.id) proposals.push(player.name + ' · ' + eventName(x.kind, t) + ' · ' + x.day);
    }
  }
  const text = proposals[template] ?? '';
  return (
    <div className="fm-stack">
      <div className="fm-card fm-stack">
        <h2>OBS / Streamlabs</h2>
        <p>
          {s.queue} {t.streamInQueue} {s.paused ? t.streamPaused : t.streamReady}
        </p>
        <div className="fm-row">
          <button
            className="btn"
            onClick={async () => {
              const r = await send({ op: 'overlay', action: 'rotate' });
              if (r?.token) setUrl(location.origin + '/fm-obs#' + r.token);
            }}
          >
            {t.streamReissueBrowserSource}{' '}
          </button>
          <button
            className="btn"
            onClick={() => send({ op: 'overlay', action: s.paused ? 'resume' : 'pause' })}
          >
            {s.paused ? t.streamResume : t.streamPause}
          </button>
          <button className="btn" onClick={() => send({ op: 'overlay', action: 'skip' })}>
            {t.streamSkip}{' '}
          </button>
          <button className="btn" onClick={() => send({ op: 'overlay', action: 'test' })}>
            {t.streamTestSignal}{' '}
          </button>
        </div>
        {url && (
          <Field name="url" label={t.streamVisibleOnceOldSourceRevoked}>
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </Field>
        )}
        <form
          className="fm-row"
          onSubmit={form((d) =>
            send({
              op: 'overlay',
              action: 'configure',
              design: {
                position: field(d, 'position'),
                color: field(d, 'color'),
                duration: Number(d.get('duration')),
              },
            }),
          )}
        >
          <Field name="color" label={t.streamColour} type="color" initial={s.overlay.color} />
          <Field
            name="position"
            label={t.labelPosition}
            initial={s.overlay.position}
            options={[
              ['top', t.streamTop],
              ['center', t.streamCentre],
              ['bottom', t.streamBottom],
            ]}
          />
          <Field
            name="duration"
            type="number"
            label={t.streamSeconds}
            initial={s.overlay.duration}
            min={3}
            max={60}
          />
          <button className="btn">{t.save}</button>
        </form>
        <a href="/studio/stream-alerts">{t.streamAutomaticMembershipAndTipAlerts}</a>
      </div>
      {f && (
        <form
          key={kind + f.id}
          className="fm-card fm-stack"
          onInput={(e) => {
            const data = new FormData(e.currentTarget);
            show({ key: previewKey, title: field(data, 'title'), text: field(data, 'text') });
          }}
          onSubmit={form((d) =>
            send({
              op: 'signal',
              book: b.id,
              stand: f.id,
              kind,
              poll: field(d, 'poll') || undefined,
              title: field(d, 'title'),
              text: field(d, 'text'),
              entry: field(d, 'entry') || undefined,
              confirmed: true,
            }),
          )}
        >
          <h2>{t.streamApproveOverlay}</h2>
          <select
            aria-label={t.import}
            value={f.id}
            onChange={(e) => {
              pickTemplate(0);
              set(e.target.value);
            }}
          >
            {options(s.frames.filter((v) => !v.withdrawn_at)).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label={t.streamEvent}
            value={kind}
            onChange={(e) => {
              pickTemplate(0);
              setKind(e.target.value);
            }}
          >
            {[
              'table',
              'lineup',
              'recap',
              'record',
              'transfer',
              'sponsor',
              'milestone',
              'board',
              'member',
              'tip',
            ].map((k, i) => (
              <option value={k} key={k}>
                {
                  [
                    t.roundTable,
                    t.streamLineUp,
                    t.streamRecap,
                    t.streamRecord,
                    t.streamTransfer,
                    t.streamSponsorship,
                    t.streamMilestone,
                    t.streamVote,
                    t.membership,
                    t.streamTip,
                  ][i]
                }
              </option>
            ))}
          </select>
          <Field name="title" label={t.headline} initial={f.editorial.headline || b.title} required />
          {proposals.length > 1 && (
            <select
              aria-label={t.labelSources}
              value={template}
              onChange={(e) => pickTemplate(Number(e.target.value))}
            >
              {proposals.map((p, i) => (
                <option value={i} key={i}>
                  {p.slice(0, 115)}
                </option>
              ))}
            </select>
          )}
          <Field key={template} name="text" type="area" label={t.preview} initial={text} required max={800} />
          {kind === 'board' && (
            <Field
              name="poll"
              label={t.streamOpenLiveVote}
              options={[
                ['', t.streamNoLiveTally],
                ...s.rounds
                  .filter(
                    (r) =>
                      r.snapshot_id === f.id &&
                      r.rules.kind === 'board' &&
                      !r.rules.secret &&
                      Date.parse(r.rules.deadline) > Date.now(),
                  )
                  .map((r) => [r.id, r.rules.title] as const),
              ]}
            />
          )}
          <Field
            name="entry"
            label={t.streamApprovedQuote}
            options={[
              ['', '–'],
              ...s.entries
                .filter((e) => e.snapshot_id === f.id && e.body.quoted && e.approval)
                .map((e) => [e.id, e.body.text] as const),
            ]}
          />
          <figure className="fm-stream-preview" data-position={s.overlay.position}>
            <figcaption>
              {t.streamLook} · {s.overlay.duration} s
            </figcaption>
            <div style={{ backgroundColor: s.overlay.color }}>
              <small>OVATEO · {f.day}</small>
              <h3>{preview?.key === previewKey ? preview.title : f.editorial.headline || b.title}</h3>
              <p>{preview?.key === previewKey ? preview.text : text}</p>
            </div>
          </figure>
          <Check name="confirm" label={t.streamAllowThisMaterialToBe} required />
          <button className="btn primary">{t.streamSendToOBS}</button>
        </form>
      )}
    </div>
  );
}
