'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  seasonStandings,
  positionUnits,
  positionUnit,
  metrics,
  milestones,
  type Magazine,
  type Frame,
  type Round,
  type PublicEntry,
} from '@aera/core/fm';
import { formatPrice } from '@/lib/money';
import { useMessages } from '../i18n';
import { BuyButton } from '../checkout/context';
import { keepsake } from './lineup';
import { questions } from './quiz';
import { useHydrated } from '../use-hydrated';
import { ManagerPractice } from './manager-practice';
import { AskForm } from '../forum/ask';
import { api } from '@/lib/api';
import type { ForumComment } from '@/lib/community';
import { Check, eventName, Field, form, field, local, playerOptions, type Send } from './common';

type Props = {
  v: Magazine;
  send: Send;
  login: string;
  signed: boolean;
  route: (section: string, id?: string, f?: Frame) => string;
  section: string;
  player: string;
  gameKind?: 'manager' | 'quiz';
};
export function Offers({
  v,
  signed,
  login,
  ids,
  follow = false,
  seat,
}: {
  v: Magazine;
  signed: boolean;
  login: string;
  ids: (string | null | undefined)[];
  follow?: boolean;
  seat?: string;
}) {
  const { fm: t } = useMessages();
  const items = v.offers.filter((o) => ids.includes(o.id));
  return (
    <div className="fm-row">
      {follow && (
        <a className="btn primary" href={'/c/' + v.creator.handle}>
          {t.follow}
        </a>
      )}
      {items.map((o) =>
        o.kind === 'tier' && !signed ? (
          <a className="btn" key={o.price_id} href={login}>
            {o.name} · {formatPrice(o.amount, o.currency)} /{' '}
            {o.interval === 'month' ? t.month : o.interval === 'year' ? t.yearly : o.interval} · {t.login}
          </a>
        ) : (
          <BuyButton
            className="btn primary"
            key={o.price_id}
            item={
              o.kind === 'tier'
                ? { kind: 'tier', id: o.id, currency: o.currency, price_id: o.price_id, seat }
                : { kind: o.kind, id: o.id, currency: o.currency, seat }
            }
          >
            {o.name} · {formatPrice(o.amount, o.currency)}
            {o.kind === 'tier'
              ? ' / ' +
                (o.interval === 'month' ? t.month : o.interval === 'year' ? t.yearly : o.interval) +
                ' ' +
                t.labelAutoRenewal
              : ''}
          </BuyButton>
        ),
      )}
      {!signed && !items.length && (
        <a className="btn" href={login}>
          {t.login}
        </a>
      )}
    </div>
  );
}
function Consent() {
  const { fm: t } = useMessages();
  return (
    <details>
      <summary>{t.labelOptionalNameAndStream}</summary>
      <Field name="name" label={t.labelDisplayName} max={48} />
      <Check name="consent" label={t.labelShowMyApprovedNamePublicly} />
      <Check name="quoted" label={t.labelAllowMyQuoteOnStream} />
      <Check name="showMembership" label={t.membershipBadge} />
      <Check name="paperConsent" label={t.pressConsent} />
    </details>
  );
}
const consent = (d: FormData) => ({
  name: field(d, 'name'),
  consent: d.has('consent'),
  quoted: d.has('quoted'),
  paperConsent: d.has('paperConsent'),
  showMembership: d.has('showMembership'),
});
const person = (v: Magazine, id: string) =>
  v.frames.findLast((f) => f.data.players.some((p) => p.id === id))?.data.players.find((p) => p.id === id);
function Game({ r, v, send, login, signed, route, player }: Props & { r: Round }) {
  const { fm: t } = useMessages();
  const a = r.rules,
    end = r.result,
    active = !v.book.archived && !end && Date.parse(a.deadline) > Date.now();
  const [selected, set] = useState<string[]>(r.mine?.body.players ?? []);
  const start = v.frames.find((f) => f.id === r.snapshot_id)!;
  const name = (id: string) => start.data.players.find((p) => p.id === id)?.name ?? id;
  const mine = r.mine?.body;
  const submit = (d: FormData) =>
    send({
      op: 'entry',
      kind: 'answer',
      book: v.book.id,
      stand: r.snapshot_id,
      round: r.id,
      body: {
        ...consent(d),
        text: field(d, 'text'),
        video: field(d, 'video') || undefined,
        choice: d.has('choice') ? Number(d.get('choice')) : undefined,
        player: field(d, 'player') || undefined,
        players: selected,
        publishTeam: a.kind === 'manager' && d.has('publishTeam'),
        captain: field(d, 'captain') || undefined,
      },
    });
  return (
    <article className="fm-card fm-stack" id={'round-' + r.id}>
      <small>
        {t[a.kind]} · {t.episode} {start.episode} · {start.day}
      </small>
      <h2>{a.title}</h2>
      <p>{a.terms}</p>
      <p>
        {t.deadline} · {local(a.deadline, t.intl, a.zone)} ({a.zone})
      </p>
      {a.kind === 'board' && (
        <p>
          {a.members ? t.gameMembers : t.gameAccounts} {t.gameOn} {local(r.created_at, t.intl)} {t.gameQuorum}{' '}
          {a.quorum} · {a.secret ? t.gameSecret : t.gameOpen} · {a.binding ? t.gameBinding : t.gameAdvisory}{' '}
          {t.gameTie}{' '}
          {{ creator: t.gameCreatorDecides, reject: t.gameRejected, repeat: t.gameNewVote }[a.tie]}
        </p>
      )}
      {r.live && (
        <div aria-live="polite">
          {r.live.map((n, i) => (
            <div key={i} className="fm-line">
              <span>{a.choices[i]}</span>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
      )}
      {a.kind === 'quiz' && <p>{t.gameOneRankedAttemptTheSolution}</p>}
      {a.kind === 'manager' && (
        <p>
          {t.game5Players} {t.captain} × {a.captain} · {mine?.used ?? 0}/{a.changes} {t.gameChanges}{' '}
          {!a.positionWeights && metrics.map((k) => t[k] + ' × ' + a.weights[k]).join(' · ')}
        </p>
      )}
      {a.kind === 'manager' && a.positionWeights && (
        <details className="fm-inset">
          <summary>{t.positionWeights}</summary>
          {positionUnits.map((role) => (
            <p key={role}>
              <strong>{role}</strong> ·{' '}
              {metrics.map((k) => t[k] + ' × ' + a.positionWeights![role][k]).join(' · ')}
            </p>
          ))}
          <p>
            {t.all} · {metrics.map((k) => t[k] + ' × ' + a.weights[k]).join(' · ')}
          </p>
        </details>
      )}
      {a.target && (
        <p>
          {start.data.league} · {a.team} · {a.target} {t.gameMissingDataStopsScoringAll}{' '}
        </p>
      )}
      {active && (!mine || (a.kind === 'manager' && a.changes > 0)) && (
        <form className="fm-stack" onSubmit={form(submit)}>
          {a.kind === 'scouts' &&
            a.players.map((id) => (
              <label className="fm-option" key={id}>
                <input type="radio" name="player" value={id} required defaultChecked={player === id} />
                <strong>{name(id)}</strong>
                <small>
                  {start.data.stats.find(
                    (x) => x.player === id && x.kind === 'league' && x.team === a.team,
                  )?.[a.metric] ?? '–'}{' '}
                  {t[a.metric]}
                </small>
              </label>
            ))}
          {a.kind === 'manager' && (
            <>
              <div className="fm-grid fm-choices">
                {a.players.map((id) => (
                  <label className="fm-check" key={id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(id)}
                      disabled={selected.length >= 5 && !selected.includes(id)}
                      onChange={() =>
                        set((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]))
                      }
                    />
                    {name(id)}{' '}
                    {a.positionWeights && (
                      <small>
                        {positionUnit(start.data.players.find((v) => v.id === id) ?? { id, name: id }) ?? '–'}
                      </small>
                    )}
                  </label>
                ))}
              </div>
              <Field
                name="captain"
                label={t.captain}
                required
                initial={mine?.captain}
                options={selected.map((id) => [id, name(id)] as const)}
              />
              <Check name="publishTeam" initial={mine?.publishTeam} label={t.shareTeamAfter} />
            </>
          )}
          {a.choices.map((choice, i) => (
            <label className="fm-option" key={choice}>
              <input name="choice" type="radio" value={i} required />
              {choice}
            </label>
          ))}
          {a.kind === 'scouts' && (
            <>
              <Field name="text" label={t.gameReasonUpTo80Characters} max={80} />
              <Field type="url" name="video" label="Videomarke (optional)" />
            </>
          )}
          {a.kind !== 'board' && <Consent />}
          {signed ? (
            r.eligible ? (
              <button className="btn primary" disabled={a.kind === 'manager' && selected.length !== 5}>
                {t.submit}
              </button>
            ) : (
              <p>{t.gameIneligibleOnTheCutoffDate}</p>
            )
          ) : (
            <a href={login} className="btn primary">
              {t.login}
            </a>
          )}
        </form>
      )}
      {mine && (
        <div className="fm-inset">
          <strong>
            {t.gameYourPick}{' '}
            {mine.player
              ? name(mine.player)
              : mine.choice !== undefined
                ? a.choices[mine.choice]
                : mine.players.map((id) => name(id) + (id === mine.captain ? ' ©' : '')).join(' · ')}
          </strong>
          <p>
            {mine.text} · {local(r.mine!.created_at, t.intl)}
          </p>
          {mine.video && <a href={mine.video}>{t.gameOriginalPrediction}</a>}
        </div>
      )}
      {end ? (
        <>
          <h3>
            {t.gameResult} {end.corrected ? '· ' + t.corrected : ''}
          </h3>
          {end.scores?.map((m) => (
            <a
              className="fm-line"
              href={route(
                'profiles',
                m.id,
                v.frames.find((f) => f.id === r.resolved_id),
              )}
              key={m.id}
            >
              <strong>{name(m.id)}</strong>
              <span>
                {m.score} {a.kind === 'manager' ? t.points : t[a.metric]}
              </span>
              {a.kind === 'scouts' && (
                <span>
                  {m.votes} {t.gamePredictions}
                </span>
              )}
            </a>
          ))}
          {end.percent != null && (
            <p>
              {end.percent.toLocaleString(t.intl, { maximumFractionDigits: 2 })} {t.gameCorrect} {end.lead}{' '}
              {t[a.metric]} {t.gameLead}{' '}
            </p>
          )}
          {end.counts?.map((n, i) => (
            <p key={i}>
              {a.choices[i]} · {n}
            </p>
          ))}
          {end.choice !== undefined && <strong>{a.choices[end.choice]}</strong>}
          {end.quorum !== undefined && (
            <p>
              {end.quorum ? t.gameQuorumMet : t.gameQuorumMissed} · {end.total} {t.gameVotes}{' '}
            </p>
          )}
          <p>{end.outcome}</p>
          {end.video && <a href={end.video}>Video ↗</a>}
          {r.mine && a.kind === 'scouts' && (
            <strong>
              {end.winners?.includes(mine?.player ?? '')
                ? t.gamePredictedTheBreakthrough
                : t.gameMissedThisTime}
            </strong>
          )}
          {end.tie && (
            <p>
              {t.gameTieLabel}{' '}
              {end.tie === 'reject'
                ? t.gameRejected
                : end.tie === 'repeat'
                  ? t.gameNewVote
                  : t.gameCreatorDecides}
            </p>
          )}
          {r.ranking?.map((x, i) => (
            <div key={i}>
              <strong>
                {x.rank ?? i + 1}. {x.name || t.gameYou} · {x.points} {t.points}
              </strong>
              {x.team && (
                <details>
                  <summary>
                    {t.team} · {start.day}
                  </summary>
                  {x.team.players.map((id) => {
                    const score = end.scores?.find((s) => s.id === id)?.score;
                    const bonus = id === x.team?.captain ? a.captain : 1;
                    return (
                      <a key={id} className="fm-line" href={route('profiles', id, start)}>
                        <span>
                          {name(id)}
                          {id === x.team?.captain ? ' · ' + t.captain : ''}
                        </span>
                        <span>{score == null ? '–' : score + ' × ' + bonus + ' = ' + score * bonus}</span>
                      </a>
                    );
                  })}
                </details>
              )}
            </div>
          ))}
        </>
      ) : (
        !active && <p>{t.gameResultsArePendingApproval}</p>
      )}
    </article>
  );
}

function Sponsor({ r, v, send, signed, login, player, route }: Props & { r: Round }) {
  const { fm: t } = useMessages(),
    a = r.rules;
  return (
    <article className="fm-card fm-stack">
      <h2>{a.title}</h2>
      <p>{a.terms}</p>
      <strong>
        {a.allocation === 'direct'
          ? t.sponsorDirectAllocationWithWaitingList
          : t.sponsorApplicationOnlyNoGuaranteedPlace}{' '}
        · {a.days} {t.sponsorDaysMax} {a.limit} {t.sponsorPerFan}{' '}
      </strong>
      <p>
        {t.sponsorStart} {a.start ? local(a.start, t.intl) : t.sponsorOnAllocation} {t.sponsorSignUpDeadline}{' '}
        {local(a.deadline, t.intl)} {t.sponsorNoAutoRenewal}{' '}
      </p>
      {a.guaranteed && <p>{t.guaranteeTerms}</p>}
      {a.tier && !a.guaranteed && <p>{t.applicationTerms}</p>}
      {a.tier && !a.guaranteed && <Offers {...{ v, login, signed }} ids={[a.tier]} />}
      {a.players
        .filter((id) => !player || id === player)
        .map((id) => {
          const p = person(v, id),
            seat = v.seats.find((s) => s.round_id === r.id && s.player === id),
            remaining = a.slots - (r.occupied?.[id] ?? 0);
          const state = seat?.status;
          const active = state === 'active';
          const name = v.entries.find(
            (e) => e.kind === 'name' && e.state === 'approved' && e.body.player === id,
          );
          const start = v.frames.findIndex((f) => f.id === r.snapshot_id);
          const observed = v.frames.slice(start).filter((f) => f.data.players.some((p) => p.id === id));
          const last = observed.at(-1);
          return (
            <div className="fm-inset fm-stack" key={id}>
              <a href={route('profiles', id)}>
                <strong>{p?.name ?? id}</strong> · {remaining}/{a.slots} {t.sponsorAvailable}{' '}
              </a>
              {name && (
                <p>
                  {t.sponsorPortalName} {name.body.text}{' '}
                  {name.body.name && ' ' + t.sponsorNamedBy + ' ' + name.body.name}
                </p>
              )}
              {(a.product || a.guaranteed) && (
                <p>
                  {v.offers
                    .filter((o) => o.id === (a.product ?? a.tier))
                    .map(
                      (o) =>
                        formatPrice(o.amount, o.currency) +
                        (o.kind === 'tier'
                          ? ' / ' +
                            (o.interval === 'month'
                              ? t.month
                              : o.interval === 'year'
                                ? t.yearly
                                : o.interval) +
                            ' ' +
                            t.labelAutoRenewal
                          : ''),
                    )
                    .join(' / ')}{' '}
                  {t.sponsorHeldFor15Minutes}{' '}
                </p>
              )}
              {seat && (
                <p>
                  {t[seat.status as keyof typeof t] ?? seat.status} · {local(seat.created_at, t.intl)} –{' '}
                  {local(seat.until_at, t.intl)}
                </p>
              )}
              {state === 'reserved' && (a.product || a.guaranteed) && seat && (
                <Offers {...{ v, login, signed }} ids={[a.product ?? a.tier]} seat={seat.id} />
              )}
              {(!seat || ['cancelled', 'ended'].includes(seat.status)) &&
                Date.parse(a.deadline) > Date.now() &&
                (signed ? (
                  <button
                    className="btn primary"
                    onClick={() => send({ op: 'seat', book: v.book.id, round: r.id, player: id })}
                  >
                    {state === 'ended' && remaining && a.allocation === 'direct'
                      ? t.renewSponsor
                      : remaining
                        ? a.allocation === 'application'
                          ? t.apply
                          : a.product || a.guaranteed
                            ? t.reserve
                            : t.sponsorSponsorPlayer
                        : t.waiting}
                  </button>
                ) : (
                  <a href={login}>{t.login}</a>
                ))}
              {seat && ['wait', 'reserved', 'application'].includes(seat.status) && (
                <button
                  className="btn small"
                  onClick={() => send({ op: 'cancel', book: v.book.id, seat: seat.id })}
                >
                  {t.cancel}
                </button>
              )}
              {(active || state === 'ended') && (
                <>
                  <h3>
                    {t.myPlayer} · {p?.name}
                  </h3>
                  {p && last && (
                    <>
                      <small>
                        {t.lastSeen} · {last.day} ·{' '}
                        {p.loan || last.data.clubs.find((c) => c.id === p.club)?.name || p.club}
                      </small>
                      <button
                        className="btn small"
                        onClick={() => keepsake(v.book, last, p.name, t.myPlayer, observed[0]!.day)}
                      >
                        {t.memoryCard} · PNG ↓
                      </button>
                    </>
                  )}
                  {observed.map((f) => {
                    const at = f.data.players.find((p) => p.id === id)!;
                    const stats = f.data.stats.find(
                      (x) => x.player === id && x.kind === 'league' && x.team === (at.team ?? f.data.team),
                    );
                    return (
                      <a href={route('profiles', id, f)} key={f.id}>
                        {f.season} · {f.day} ·{' '}
                        {f.data.clubs.find((c) => c.id === at.club)?.name ?? at.team ?? '–'} ·{' '}
                        {stats?.minutes ?? '–'} {t.minutes} · {stats?.goals ?? '–'} {t.goals}
                      </a>
                    );
                  })}
                  {milestones(v.frames.slice(start), id).map((m) => (
                    <a
                      key={m.kind}
                      href={route(
                        'profiles',
                        id,
                        v.frames.find((f) => f.id === m.frame),
                      )}
                    >
                      {m.day} · {eventName(m.kind, t)} ↗
                    </a>
                  ))}
                  {active && p?.generated && (
                    <form
                      className="fm-stack"
                      onSubmit={form((d) =>
                        send({
                          op: 'entry',
                          kind: 'name',
                          stand: r.snapshot_id,
                          book: v.book.id,
                          body: { player: id, text: field(d, 'text'), ...consent(d) },
                        }),
                      )}
                    >
                      <Field name="text" max={50} label={t.sponsorSuggestAPortalName} required />
                      <Consent />
                      <button className="btn">{t.submit}</button>
                    </form>
                  )}
                </>
              )}
            </div>
          );
        })}
    </article>
  );
}
function Discussion({ p, e }: { p: Props; e: PublicEntry }) {
  const { fm: t } = useMessages();
  const { v, send, route, signed } = p;
  const [reply, set] = useState('');
  const children = v.entries.filter((x) => x.parent_id === e.id);
  const support = children.filter((c) => c.kind === 'support');

  const related = v.frames.filter((f) => f.data.players.some((a) => a.id === e.body.player));
  const respond = (kind: string, text: string) =>
    send({ op: 'entry', kind, book: v.book.id, stand: e.snapshot_id, parent: e.id, body: { text } });
  return (
    <article className="fm-card fm-stack" id={'entry-' + e.id}>
      <small>
        {e.body.name || t.labelFan} {e.founder && t.labelEarlySupporter} {e.foundingMember && t.founding} ·{' '}
        {local(e.created_at, t.intl)} · {t[e.state as keyof typeof t] ?? e.state}
      </small>
      <h3>{e.body.text}</h3>
      {e.decisions
        ?.filter((d) => d.target)
        .map((d) => (
          <a key={d.stand} href={'#entry-' + d.target}>
            {t.merged} · {v.entries.find((other) => other.id === d.target)?.body.text} ↗
          </a>
        ))}
      {v.entries
        .filter((other) => other.decisions?.some((d) => d.target === e.id))
        .map((other) => (
          <a key={other.id} href={'#entry-' + other.id}>
            {t.merged} · {other.body.text} ↗
          </a>
        ))}
      {e.body.player && <a href={route('profiles', e.body.player)}>{person(v, e.body.player)?.name} ↗</a>}
      {e.kind === 'transfer' && (
        <>
          <p>
            {e.body.position} · {e.body.role} {t.labelFanEstimate} {e.body.estimate ?? '–'}
          </p>
          {related.map((f) => {
            const x = f.data.players.find((a) => a.id === e.body.player)!;
            const stat = f.data.stats.find(
              (a) => a.player === x.id && a.team === x.team && a.kind === 'league',
            );
            const deal = f.data.transfers.find((a) => a.player === x.id);
            return (
              <p key={f.id}>
                {f.day} {t.labelAppearances} {stat?.appearances ?? '–'} {t.labelRating} {stat?.rating ?? '–'}{' '}
                {t.labelMarketValue} {x.value ?? '–'} {t.labelFee} {deal?.fee ?? '–'}
              </p>
            );
          })}
        </>
      )}
      {e.decisions?.map((d, i) => {
        const at = v.frames.find((f) => f.id === d.stand);
        return (
          <p key={i}>
            <a href={route('cover', '', at)}>
              #{at?.episode} · {t[d.status as keyof typeof t] ?? d.status}
            </a>{' '}
            · {d.note} {d.video && <a href={d.video}>Video ↗</a>}
          </p>
        );
      })}
      {e.body.video && <a href={e.body.video}>Video ↗</a>}
      {children
        .filter((c) => c.kind === 'comment')
        .map((c) => (
          <blockquote key={c.id}>
            {c.body.name} {c.body.text}
          </blockquote>
        ))}
      {signed && (
        <div className="fm-row">
          <button
            className="btn small"
            disabled={support.some((c) => c.mine)}
            onClick={() => respond('support', '')}
          >
            {t.support} · {support.length}
          </button>
          <button className="btn small" onClick={() => set('comment')}>
            {t.submitComment}
          </button>
          <button className="btn small" onClick={() => set('report')}>
            {t.report}
          </button>
        </div>
      )}
      {reply && (
        <form
          className="fm-row"
          onSubmit={form(async (d) => {
            if (await respond(reply, field(d, 'text'))) set('');
          })}
        >
          <Field name="text" required label={reply === 'report' ? t.labelReportReason : t.labelComment} />
          <button className="btn">{t.labelSend}</button>
        </form>
      )}
    </article>
  );
}
export function Community(p: Props) {
  const { v, send, signed, login, section, player } = p,
    { fm: t } = useMessages();
  const [query, set] = useState(''),
    [answer, show] = useState<number>(),
    [question, next] = useState(0);
  const f = v.frames.at(-1)!,
    market = section === 'market',
    board = section === 'board',
    sponsor = section === 'sponsors';
  const topics = v.entries.filter(
    (e) =>
      (market ? e.kind === 'transfer' : ['proposal', 'legend'].includes(e.kind)) &&
      (!player || e.body.player === player) &&
      [e.body.text, e.body.role, e.body.position, e.body.player && person(v, e.body.player)?.name]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const hydrated = useHydrated();
  const [issue, select] = useState(''),
    [correct, score] = useState(0),
    [best, record] = useState(0);
  const issues =
    section === 'community' && p.gameKind !== 'manager'
      ? v.frames.filter((a) => a.editorial.sections.includes('community')).toReversed()
      : [];
  const decks = issues
    .map((at) => ({
      at,
      items: questions(at, t).filter(
        (item) =>
          !v.rounds.some((r) => r.rules.kind === 'quiz' && !r.result && r.rules.title === item.question),
      ),
    }))
    .filter((d) => d.items.length);
  const selected = issue || decks[0]?.at.id;
  const seen = new Set<string>();
  const practice = decks.flatMap(({ at, items }) =>
    selected === 'all' || at.id === selected
      ? items.flatMap((item) => {
          if (seen.has(item.question)) return [];
          seen.add(item.question);
          return [{ ...item, at }];
        })
      : [],
  );
  const game = practice[question % practice.length];
  function answerQuiz(index: number) {
    if (!game || answer != null) return;
    const n = correct + Number(game.answer === index);
    score(n);
    show(index);
    if (question === practice.length - 1) record(Math.max(best, n));
  }
  function resetQuiz() {
    next(0);
    score(0);
    show(undefined);
  }
  const rounds = v.rounds.filter((r) =>
    board
      ? r.rules.kind === 'board'
      : sponsor
        ? r.rules.kind === 'sponsor'
        : !market &&
          (!p.gameKind || r.rules.kind === p.gameKind) &&
          !['board', 'sponsor'].includes(r.rules.kind) &&
          (!player || r.rules.players.includes(player)),
  );
  const router = useRouter();
  const live = rounds.some((r) => r.live && Date.parse(r.rules.deadline) > Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [live, router]);
  const scores =
    section === 'community'
      ? seasonStandings(v.rounds, v.frames).filter((g) => !p.gameKind || g.kind === p.gameKind)
      : [];
  return (
    <div className="fm-stack">
      {(market || board) && (
        <>
          <div className="fm-card fm-stack">
            <h2>{market ? t.market : t.board}</h2>
            {signed && !v.book.archived ? (
              <form
                className="fm-stack"
                onSubmit={form((d) =>
                  send({
                    op: 'entry',
                    kind: market ? 'transfer' : field(d, 'kind'),
                    book: v.book.id,
                    stand: f.id,
                    body: {
                      text: field(d, 'text'),
                      player: field(d, 'player') || undefined,
                      position: field(d, 'position') || undefined,
                      role: field(d, 'role') || undefined,
                      estimate: field(d, 'estimate') ? Number(d.get('estimate')) : undefined,
                      ...consent(d),
                    },
                  }),
                )}
              >
                {!market && (
                  <Field
                    name="kind"
                    label={t.labelPost}
                    options={[
                      ['proposal', t.labelMotion],
                      ['legend', t.labelNominateALegend],
                    ]}
                  />
                )}
                <Field
                  name="player"
                  label={t.player}
                  options={[['', t.labelFreeText], ...playerOptions(f.data.players)]}
                />
                {market && (
                  <div className="fm-grid">
                    <Field name="position" label={t.labelPosition} />
                    <Field name="role" label={t.role} />
                    <Field type="number" name="estimate" label={t.priceIdea} min={0} />
                  </div>
                )}
                <Field name="text" type="area" label={t.labelSuggestionAndReason} required />
                <Consent />
                <button className="btn primary">{t.labelSubmitForModeration}</button>
              </form>
            ) : (
              <a href={login}>{t.login}</a>
            )}
          </div>
          <input
            placeholder={t.search}
            aria-label={t.search}
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          {market ? (
            <TransferList p={p} entries={topics} />
          ) : (
            topics.map((e) => <Discussion key={e.id} e={e} p={p} />)
          )}
        </>
      )}
      {section === 'community' && (
        <div className="fm-row">
          {p.gameKind && <h2>{t[p.gameKind]}</h2>}
          {(['community', 'manager', 'quiz'] as const)
            .filter((k) => k !== (p.gameKind ?? 'community'))
            .map((k) => (
              <a className="btn small" key={k} href={p.route(k)}>
                {t[k]}
              </a>
            ))}
        </div>
      )}
      {rounds.map((r) =>
        r.rules.kind === 'sponsor' ? <Sponsor {...p} key={r.id} r={r} /> : <Game {...p} key={r.id} r={r} />,
      )}
      {!rounds.length &&
        !market &&
        !game &&
        (p.gameKind === 'manager' && !v.rounds.some((r) => r.rules.kind === 'manager') ? (
          <ManagerPractice key={f.id} frames={v.frames} />
        ) : (
          <p className="fm-card">{t.labelNoRoundsPublishedForThis}</p>
        ))}
      {scores.map((group) => (
        <article key={group.key} className="fm-card fm-stack">
          <h2>
            {t.labelSeasonStandings} · {group.season} · {t[group.kind]}
          </h2>
          <small>{t.publishedScores}</small>
          {group.rows.map((x) => (
            <details key={x.id}>
              <summary>
                {x.rank}. {x.name || t.gameYou} · {x.points} {t.points}
              </summary>
              {x.rounds.map((id) => {
                const r = v.rounds.find((r) => r.id === id)!;
                const end = v.frames.find((f) => f.id === r.resolved_id);
                return (
                  <a className="fm-line" key={id} href={p.route('community', '', end) + '#round-' + id}>
                    {r.rules.title} · #{end?.episode} ↗
                  </a>
                );
              })}
            </details>
          ))}
        </article>
      ))}
      {section === 'community' && (
        <>
          {!p.gameKind && v.question && <Questions key={v.question.id} q={v.question} creator={v.creator} />}
          {game && (
            <article className="fm-card fm-stack">
              <h2>{t.labelPracticeQuizUnranked}</h2>
              {decks.length > 1 && (
                <select
                  aria-label={t.quiz + ' · ' + t.episode}
                  value={selected}
                  onChange={(ev) => {
                    select(ev.target.value);
                    resetQuiz();
                    record(0);
                  }}
                >
                  <option value="all">{t.fullRun}</option>
                  {decks.map(({ at }) => (
                    <option value={at.id} key={at.id}>
                      #{at.episode} · {at.day} · {at.data.clubs.find((c) => c.id === at.data.club)?.name}
                    </option>
                  ))}
                </select>
              )}
              <small>
                #{game.at.episode} · {question + 1} / {practice.length} · {correct} {t.points}
                {best > 0 ? ' · ' + t.personalBest + ' ' + best : ''}
              </small>
              <progress max={practice.length} value={question + Number(answer != null)} aria-label={t.quiz} />
              <p>{game.question}</p>
              <div className="fm-row">
                {game.choices.map((x, i) => (
                  <button
                    type="button"
                    className="btn"
                    key={x}
                    aria-pressed={answer === i}
                    disabled={!hydrated || answer != null}
                    onClick={() => answerQuiz(i)}
                  >
                    {x}
                  </button>
                ))}
                {answer == null && (
                  <button type="button" className="btn" disabled={!hydrated} onClick={() => answerQuiz(-1)}>
                    {t.labelShowSolution}
                  </button>
                )}
              </div>
              {answer != null && (
                <div className="fm-row" role="status">
                  <strong>
                    {answer === game.answer ? '✓ ' : answer === -1 ? '' : '× '}
                    {game.choices[game.answer]}
                  </strong>
                  {game.match && <a href={p.route('matches', game.match, game.at)}>{t.matchReport} ↗</a>}
                  {game.player && game.at.editorial.sections.includes('profiles') && (
                    <a href={p.route('profiles', game.player, game.at)}>{t.profiles} ↗</a>
                  )}
                  {question === practice.length - 1 ? (
                    <button type="button" className="btn small" onClick={resetQuiz}>
                      {t.restartFM}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => {
                        show(undefined);
                        next(question + 1);
                      }}
                    >
                      {t.practiceNext}
                    </button>
                  )}
                </div>
              )}
            </article>
          )}
          {!p.gameKind &&
            v.challenges.map((c) => (
              <section key={c.id} className="fm-card fm-stack">
                <h2>{c.rules.title}</h2>
                <p>
                  {c.rules.terms} · {c.rules.day}
                </p>
                {c.results?.map((row) => (
                  <a href={row.url} key={row.url}>
                    {row.name} · {row.score ?? '–'}
                  </a>
                ))}
              </section>
            ))}
          <div className="fm-row">
            <BuyButton className="btn" item={{ kind: 'tip', currency: v.creator.currency }}>
              {t.tip}
            </BuyButton>
            <a href={'/c/' + v.creator.handle + '/forum'}>{t.labelQuestionsAndDiscussion}</a>
            <small>{t.labelPaymentNeverGuaranteesASporting}</small>
          </div>
        </>
      )}
    </div>
  );
}

// Each reader can cost a selection from the shared, moderated list. Estimates
// are maintained separately from any released in-game value or actual fee.
function TransferList({ p, entries }: { p: Props; entries: PublicEntry[] }) {
  const { fm: t } = useMessages();
  const [budget, setBudget] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [position, setPosition] = useState('');
  const [status, setStatus] = useState('');
  const choices = entries.filter((e) => selected.includes(e.id));
  const missing = choices.filter((e) => e.body.estimate == null).length;
  const amount = choices.reduce((sum, e) => sum + (e.body.estimate ?? 0), 0);
  const left = Number(budget) - amount;
  const rows = entries.filter(
    (e) => (!position || e.body.position === position) && (!status || e.state === status),
  );
  const positions = [...new Set(entries.map((e) => e.body.position).filter(Boolean))];
  const states = [...new Set(entries.map((e) => e.state))];
  const number = (n: number | undefined) =>
    n == null ? '–' : n.toLocaleString(t.intl, { maximumFractionDigits: 2 });
  return (
    <>
      <div className="fm-card fm-stack">
        <h3>{t.shortlist}</h3>
        <div className="fm-grid">
          <Field name="positionFilter" label={t.labelPosition}>
            <select value={position} onChange={(e) => setPosition(e.target.value)}>
              <option value="">{t.all}</option>
              {positions.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field name="statusFilter" label={t.market}>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t.all}</option>
              {states.map((v) => (
                <option value={v} key={v}>
                  {t[v as keyof typeof t] ?? v}
                </option>
              ))}
            </select>
          </Field>
          <Field name="budget" label={t.transferLimit}>
            <input
              type="number"
              min={0}
              max={1e13}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </Field>
        </div>
        {!!entries.length && (
          <div className="fm-table" tabIndex={0} role="region" aria-label={t.shortlist}>
            <table>
              <caption>
                {t.compare} · {t.labelFiguresInSavedUnits}
              </caption>
              <thead>
                <tr>
                  {[
                    t.compare,
                    t.player,
                    t.labelPosition,
                    t.role,
                    t.priceIdea,
                    t.marketValue,
                    t.minutes,
                    t.rating,
                    t.support,
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries
                  .filter((e) => rows.includes(e) || choices.includes(e))
                  .map((e) => {
                    const id = e.body.player;
                    const frame = id
                      ? p.v.frames.findLast((f) => f.data.players.some((a) => a.id === id))
                      : undefined;
                    const player = frame?.data.players.find((x) => x.id === id);
                    const stats = frame?.data.stats.find(
                      (r) => r.kind === 'league' && r.player === id && r.team === player?.team,
                    );
                    const label = player?.name ?? e.body.text.slice(0, 70);
                    return (
                      <tr key={e.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={t.compare + ' · ' + label}
                            checked={selected.includes(e.id)}
                            onChange={(ev) =>
                              setSelected(
                                ev.target.checked ? [...selected, e.id] : selected.filter((k) => k !== e.id),
                              )
                            }
                          />
                        </td>
                        <td>
                          <a href={'#entry-' + e.id}>{label}</a>
                          <br />
                          <small>{frame?.day}</small>
                        </td>
                        <td>{e.body.position || player?.position || '–'}</td>
                        <td>{e.body.role || '–'}</td>
                        <td>{number(e.body.estimate)}</td>
                        <td>{number(player?.value)}</td>
                        <td>{number(stats?.minutes)}</td>
                        <td>{number(stats?.rating)}</td>
                        <td>
                          {p.v.entries.filter((x) => x.parent_id === e.id && x.kind === 'support').length}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
        <div aria-live="polite" className="fm-row">
          <strong>
            {t.labelFanEstimate} {number(amount)}
          </strong>
          {missing > 0 && (
            <span>
              {t.unpriced} · {missing}
            </span>
          )}
          {budget && (
            <strong>
              {left < 0 ? t.tooExpensive : t.remainingBudget} · {number(Math.abs(left))}
            </strong>
          )}
        </div>
      </div>
      {entries
        .filter((e) => rows.includes(e) || choices.includes(e))
        .map((e) => (
          <Discussion key={e.id} e={e} p={p} />
        ))}
      {!rows.length && <p>{t.noResults}</p>}
    </>
  );
}

function Questions({ q, creator }: { q: NonNullable<Magazine['question']>; creator: Magazine['creator'] }) {
  const { fm: t } = useMessages();
  const [mine, setMine] = useState<ForumComment[]>([]);
  const [saved, save] = useState(false);
  useEffect(() => {
    if (!q.canWrite) return;
    let live = true;
    void api<{ items: ForumComment[] }>('GET', '/threads/' + q.id + '/comments?sort=new')
      .then((page) => {
        if (live) setMine(page.items.filter((x) => x.mine));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [q.canWrite, q.id]);
  return (
    <section className="fm-card fm-stack">
      <h2>
        <a href={q.path}>{q.title} ↗</a>
      </h2>
      <small>
        {t.deadline} · {local(q.round.ends_at, t.intl)} · {t.labelPaymentNeverGuaranteesASporting}
      </small>
      {q.canWrite && (
        <AskForm
          threadId={q.id}
          creator={creator}
          forumId={q.forumId}
          round={q.round}
          questions={mine}
          needsName={q.needsName && !saved}
          zone={Intl.DateTimeFormat().resolvedOptions().timeZone}
          onSend={async (blocks, author_name) => {
            const made = await api<ForumComment>('POST', '/threads/' + q.id + '/comments', {
              blocks,
              author_name,
            });
            setMine([made, ...mine]);
            save(true);
          }}
        />
      )}
      {saved && <small role="status">{t.saved}</small>}
    </section>
  );
}
