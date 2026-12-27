import { createHash } from 'node:crypto';
import { matchTeam, teamImages } from './team-art';
import { z } from 'zod';
import {
  snapshot,
  bookInput,
  edition,
  accessRule,
  changes,
  carryPictures,
  roundInput,
  film,
  ballot,
  evaluate,
  scopeRules,
  type Edition,
  type PressMaterial,
  type Entry,
  type Rules,
  type Snapshot,
  type Result,
  type Signal,
  type Overlay,
  type Rule,
} from '@aera/core/fm';
import { createToken, hashToken } from '@aera/core/tokens';
import type { DbLike, creators, fm_books, fm_rounds, fm_snapshots, Prisma } from '@aera/db';
import { correctFootball, CorrectionError, reserveSeat, Capacity } from '@aera/db/football';
import type { FastifyRequest } from 'fastify';
import { audit } from '../audit';
import { notFound } from '../problem';
import { requireOwnImage } from '../creators';
import { requireCreator, teamRoleRequired } from '../../plugins/sessions';
import { active, bookView, conflict, frame, published, windowIds, gates, rights } from './access';
import { comparisons, entryView, roundViews, seatView } from './reader';

const uuid = z.uuid(),
  id = { book: uuid },
  stamp = z.iso.datetime({ offset: true });
const overlay = z.strictObject({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  position: z.enum(['top', 'bottom', 'center']),
  duration: z.int().min(3).max(60),
});
const safe = z
  .string()
  .trim()
  .max(800)
  .refine((s) => !s.includes('\0'));
export const command = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('enable'), enabled: z.boolean() }),
  z.strictObject({ op: z.literal('book'), book: uuid.optional(), input: bookInput }),
  z.strictObject({ op: z.literal('archive'), ...id, archived: z.boolean() }),
  z.strictObject({
    op: z.literal('import'),
    ...id,
    episode: z.int().min(1).max(1000000),
    packet: snapshot,
    confirm: z.boolean(),
    identity: z.array(z.string().max(80)).max(8000).default([]),
    correct: uuid.optional(),
    reason: safe.default(''),
  }),
  z.strictObject({
    op: z.literal('edit'),
    ...id,
    stand: uuid,
    input: edition,
    episode: z.int().min(1).max(1000000),
  }),
  z.strictObject({
    op: z.literal('release'),
    ...id,
    stand: uuid,
    at: stamp.optional(),
    confirm: z.boolean().default(false),
  }),
  z.strictObject({ op: z.literal('unschedule'), ...id, stand: uuid }),
  z.strictObject({ op: z.literal('review'), ...id, stand: uuid }),
  z.strictObject({
    op: z.literal('withdraw'),
    ...id,
    stand: uuid,
    confirm: z.boolean(),
    affected: z.int().nonnegative().optional(),
  }),
  z.strictObject({ op: z.literal('rule'), ...id, input: accessRule }),
  z.strictObject({ op: z.literal('round'), ...id, stand: uuid, input: roundInput }),
  z.strictObject({
    op: z.literal('resolve'),
    ...id,
    round: uuid,
    stand: uuid,
    publish: z.boolean(),
    outcome: safe.default(''),
    video: film.default(''),
    broadcast: z.boolean().default(false),
    entry: uuid.optional(),
  }),
  z.strictObject({
    op: z.literal('moderate'),
    ...id,
    entry: uuid,
    state: z.enum([
      'approved',
      'hidden',
      'blocked',
      'watch',
      'signed',
      'declined',
      'implemented',
      'deferred',
      'merged',
    ]),
    note: safe.default(''),
    target: uuid.optional(),
    player: z
      .string()
      .regex(/^[a-zA-Z0-9._-]{1,64}$/)
      .optional(),
    stand: uuid.optional(),
    video: film.optional(),
  }),
  z.strictObject({ op: z.literal('allocate'), ...id, seat: uuid }),
  z.strictObject({
    op: z.literal('challenge'),
    ...id,
    guest: uuid,
    rules: z.strictObject({
      title: safe,
      season: safe,
      day: z.iso.date(),
      metric: z.enum(['points', 'goals', 'won']),
      terms: safe,
      game: z.enum(['FM26', 'FM27']),
    }),
  }),
  z.strictObject({ op: z.literal('respond'), ...id, challenge: uuid, action: z.enum(['accepted', 'left']) }),
  z.strictObject({
    op: z.literal('overlay'),
    action: z.enum(['rotate', 'pause', 'resume', 'skip', 'test', 'configure']),
    design: overlay.optional(),
  }),
  z.strictObject({
    op: z.literal('signal'),
    ...id,
    stand: uuid,
    kind: z.enum([
      'milestone',
      'sponsor',
      'transfer',
      'board',
      'record',
      'table',
      'lineup',
      'recap',
      'member',
      'tip',
    ]),
    title: safe,
    text: safe,
    entry: uuid.optional(),
    poll: uuid.optional(),
    confirmed: z.literal(true),
  }),
]);
type Cmd = z.infer<typeof command>;
const defaultOverlay = { color: '#16483c', position: 'bottom', duration: 8 };
export const design = (raw: unknown): Overlay => overlay.safeParse(raw).data ?? defaultOverlay;
export const team = ['editorial', 'moderation', 'finance'] as const;
export const studioQuery = z.object({
  status: z.literal('1').optional(),
  book: z.uuid().optional(),
  at: z.uuid().optional(),
  press: z.enum(['month', 'season']).optional(),
});

export async function studio(
  request: FastifyRequest,
  { status, book, at, press }: z.infer<typeof studioQuery>,
) {
  const db = request.server.ctx.db,
    auth = requireCreator(request),
    creator_id = auth.creatorId;
  // The plugin guard checks the platform switch. The team menu also needs the current creator's opt-in.
  if (status) {
    const config = await db.fm_studios.findUnique({ where: { creator_id }, select: { enabled: true } });
    return { enabled: config?.enabled ?? false };
  }
  const can = (role: (typeof team)[number]) => !auth.team || auth.team.roles.includes(role);
  const on = await active(db);
  const config = await db.fm_studios.findUnique({
    where: { creator_id },
    include: { creators: { select: { handle: true } } },
  });
  const available = !!(on && config?.enabled);
  if (auth.team && !available) throw notFound();
  const books = available
    ? await db.fm_books.findMany({
        where: { creator_id },
        orderBy: [{ featured: 'desc' }, { created_at: 'desc' }],
      })
    : [];
  const current = book ? books.find((b) => b.id === book) : books[0];
  if (book && !current && available) throw notFound();
  const book_id = current?.id;
  const filter = { book_id };
  const timeline =
    book_id && (can('editorial') || can('finance') || can('moderation'))
      ? await db.fm_snapshots.findMany({
          where: filter,
          select: {
            id: true,
            game_day: true,
            episode: true,
            revision: true,
            season: true,
            packet_bytes: true,
            withdrawn_at: true,
            release_at: true,
          },
          orderBy: [{ game_day: 'asc' }, { id: 'asc' }],
        })
      : [];
  const index = timeline.map((x) => ({
    id: x.id,
    day: x.game_day.toISOString().slice(0, 10),
    episode: x.episode,
    revision: x.revision,
    season: x.season,
    withdrawn: !!x.withdrawn_at,
    published: !x.withdrawn_at && !!x.release_at && x.release_at <= new Date(),
  }));
  const end = at ? timeline.findIndex((s) => s.id === at) : timeline.length - 1;
  if (at && end < 0) throw notFound();
  if (press) {
    if (!book_id || !at || !can('editorial')) throw notFound();
    const target = await db.fm_snapshots.findFirst({ where: { book_id, id: at, withdrawn_at: null } });
    if (!target) throw notFound();
    const day = target.game_day.toISOString().slice(0, 10);
    const from = press === 'month' ? day.slice(0, 7) + '-01' : '';
    const material: PressMaterial = { rows: [], names: [], games: [], moves: [], awards: [] };
    const games = new Map<string, PressMaterial['games'][number]>();
    const moves = new Map<string, PressMaterial['moves'][number]>();
    const titles = new Set<string>(),
      people = new Map<string, string>();
    const candidates = timeline.filter(
      (x) =>
        x.season === target.season &&
        x.episode <= target.episode &&
        x.game_day <= target.game_day &&
        x.game_day.toISOString().slice(0, 10) >= from &&
        !x.withdrawn_at &&
        (x.id === target.id || (x.release_at && x.release_at <= new Date())),
    );
    while (candidates.length) {
      const batch = windowIds(candidates);
      candidates.length -= batch.length;
      const rows: fm_snapshots[] = await db.fm_snapshots.findMany({
        where: { book_id, id: { in: batch }, withdrawn_at: null, OR: [published(), { id: at }] },
      });
      for (const row of rows.sort(
        (a, b) => Number(b.id === at) - Number(a.id === at) || batch.indexOf(b.id) - batch.indexOf(a.id),
      )) {
        if (row.lineage === target.lineage && row.id !== at) continue;
        const f = frame(row),
          d = f.data;
        material.rows.push({ id: f.id, day: f.day, episode: f.episode });
        for (const m of d.matches) {
          if (m.homeGoals == null || m.day < from || m.day > day || games.has(m.id)) continue;
          const { id, day: played, home, away, homeGoals, awayGoals, competition, report } = m;
          games.set(id, { id, day: played, home, away, homeGoals, awayGoals, competition, report });
        }
        for (const v of d.transfers) {
          if (v.day < from || v.day > day) continue;
          const key = JSON.stringify([v.day, v.player, v.from, v.to]);
          if (!moves.has(key))
            moves.set(key, { day: v.day, player: v.player, from: v.from, to: v.to, loan: v.loan });
        }
        for (const p of d.players) if (!people.has(p.id)) people.set(p.id, p.name);
        for (const h of d.honours) titles.add(h.title);
      }
    }
    material.rows.reverse();
    material.moves = [...moves.values()].reverse();
    material.names = [...new Set(material.moves.map((v) => v.player))].map((id) => [
      id,
      people.get(id) ?? id,
    ]);
    material.awards = [...titles];
    material.games = [...games.values()].sort((a, b) => a.day.localeCompare(b.day));
    return material;
  }
  const frames =
    book_id && can('editorial')
      ? await db.fm_snapshots.findMany({
          where: { book_id, id: { in: windowIds(timeline.slice(0, end + 1)) } },
          orderBy: [{ game_day: 'desc' }, { id: 'desc' }],
        })
      : [];
  const rounds =
    book_id && (can('editorial') || can('moderation'))
      ? await db.fm_rounds.findMany({ where: filter, orderBy: { created_at: 'desc' } })
      : [];
  const entries =
    book_id && can('moderation')
      ? await db.fm_entries.findMany({
          where: { book_id, kind: { not: 'lineup' } },
          orderBy: { created_at: 'desc' },
          take: 500,
        })
      : [];
  const visible = new Set(frames.map((s) => s.id));
  const reports = book_id && can('finance') ? await report(db, book_id, creator_id) : [];
  const issues = frames.reverse().map((row) => {
    const issue = frame(row);
    if (!issue.withdrawn_at) issue.teamMatches = matchTeam(issue.data);
    return issue;
  });
  return {
    enabled: available,
    index,
    active: on,
    books: books.map((b) => bookView(b, config!.creators.handle)),
    frames: issues,
    teamImages: teamImages(issues),
    questions:
      book_id && !auth.team
        ? await db.forum_threads.findMany({
            where: {
              creator_id,
              type: 'questions',
              deleted_at: null,
              status: 'visible',
              forums: { deleted_at: null },
            },
            select: { id: true, title: true },
            orderBy: { created_at: 'desc' },
            take: 100,
          })
        : undefined,
    rules: book_id && can('finance') ? await db.fm_rules.findMany({ where: filter }) : [],
    rounds: await roundViews(db, rounds, undefined, visible, true),
    entries: entries
      .filter((e) => {
        if (!e.round_id || e.kind !== 'answer') return true;
        const r = rounds.find((r) => r.id === e.round_id);
        return r && r.closes_at <= new Date() && r.kind !== 'board';
      })
      .map((e) => entryView(e, undefined, true)),
    seats:
      book_id && can('moderation')
        ? (await db.fm_seats.findMany({ where: { fm_rounds: filter } })).map(seatView)
        : [],
    challenges: book_id && can('editorial') ? await comparisons(db, book_id, [], true) : [],
    reports,
    paused: config?.paused ?? false,
    overlay: design(config?.overlay),
    queue: available ? await db.fm_stream.count({ where: { creator_id, shown_at: null } }) : 0,
  };
}
async function report(db: DbLike, book_id: string, creator_id: string) {
  const [stats] = await db.$queryRaw<
    Record<string, number>[]
  >`select (select coalesce(sum(value),0)::int from analytics_daily where creator_id=${creator_id}::uuid and metric='fm_views' and dimension=${book_id}) as views,count(*)::int readers,count(*) filter(where visits>1)::int returning_readers,
 (select count(*)::int from fm_seats s join fm_rounds o on o.id=s.round_id where o.book_id=${book_id}::uuid and s.status='active' and s.until_at>now()) seats,
 (select count(distinct user_id)::int from fm_entries where book_id=${book_id}::uuid) participants,
 (select count(distinct user_id)::int from entitlements where creator_id=${creator_id}::uuid and resource_type='tier' and starts_at<=now() and revoked_at is null and (ends_at is null or ends_at>now())) members
 from fm_readers where book_id=${book_id}::uuid`;
  // Read reversals from the same ledger as the creator statements. Costs stay unknown until settlement.
  const payments = await db.$queryRaw<Record<string, string | number | null>[]>`with paid as (
    select p.* from payments p
    left join fm_sales o on o.order_id=p.order_id
    left join fm_joins j on j.subscription_id=p.subscription_id
    where p.creator_id=${creator_id}::uuid and p.paid_at is not null and coalesce(o.book_id,j.book_id)=${book_id}::uuid
  ), returned as (
    select p.id, -sum(e.amount_minor) filter(where e.account='gross') as gross,
      sum(e.amount_minor) filter(where e.account='creator_balance') as net
    from paid p join ledger_transactions t on t.payment_id=p.id
    join ledger_entries e on e.transaction_id=t.id and e.creator_id=p.creator_id and e.currency=p.currency
    where t.kind in ('refund','dispute','dispute_won') group by p.id
  )
  select p.currency,count(*)::int purchases,count(*) filter(where r.gross>0)::int refunds,
    sum(p.gross_minor)::text gross_minor,coalesce(sum(r.gross),0)::text returned_minor,
    case when bool_and(p.platform_fee_minor is not null and p.processing_fee_minor is not null)
        then sum(p.platform_fee_minor+p.processing_fee_minor)::text end fees_minor,
    case when bool_and(p.creator_net_minor is not null)
        then sum(p.creator_net_minor-coalesce(r.net,0))::text end net_minor
  from paid p left join returned r using(id) group by p.currency order by p.currency`;
  const editions = await db.$queryRaw<Record<string, number>[]>`with visits as (
    select episode,count(*)::int as previews from fm_previews where book_id=${book_id}::uuid group by episode
  ), acquisitions as (
    select s.episode,o.user_id,o.paid_at from fm_sales s join orders o on o.id=s.order_id
      where o.status in ('paid','partially_refunded') and s.book_id=${book_id}::uuid and o.creator_id=${creator_id}::uuid
    union all
    select j.episode,p.user_id,min(p.paid_at) from fm_joins j join payments p on p.subscription_id=j.subscription_id
      where j.book_id=${book_id}::uuid and p.creator_id=${creator_id}::uuid and p.paid_at is not null and p.status in ('succeeded','partially_refunded')
      group by j.subscription_id,p.user_id
  ), sold as (
    select s.episode,count(*)::int as sales,count(distinct v.user_id)::int as converted
    from acquisitions s left join fm_previews v on v.book_id=${book_id}::uuid and v.user_id=s.user_id
      and v.episode=s.episode and v.created_at<=s.paid_at group by s.episode)
  select episode,coalesce(previews,0) previews,coalesce(sales,0) sales,coalesce(converted,0) converted
  from visits full join sold using(episode) order by episode desc`;
  return [stats!, ...payments, ...editions];
}

async function queue(
  db: DbLike,
  creator_id: string,
  event_key: string,
  payload: Signal,
  snapshot_id?: string,
  entry_id?: string,
) {
  if (
    entry_id &&
    !(await db.fm_entries.count({
      where: {
        id: entry_id,
        approval: true,
        body: { path: ['quoted'], equals: true },
        fm_books: { creator_id },
      },
    }))
  )
    throw conflict('consent');
  await db.fm_stream.createMany({
    data: [
      {
        creator_id,
        event_key: createHash('sha256').update(event_key).digest('hex'),
        payload,
        snapshot_id,
        entry_id,
      },
    ],
    skipDuplicates: true,
  });
}
async function checkProducts(
  db: DbLike,
  creator_id: string,
  r: Pick<Rule, 'tier_id' | 'product_id' | 'pass_id'>,
) {
  const owner = { creator_id, status: 'published' };
  if (r.tier_id && !(await db.tiers.count({ where: { ...owner, id: r.tier_id } }))) throw notFound();
  if (
    r.product_id &&
    !(await db.products.count({
      where: { ...owner, id: r.product_id, deleted_at: null, kind: { not: 'license_key' } },
    }))
  )
    throw notFound();
  if (r.pass_id && !(await db.passes.count({ where: { ...owner, id: r.pass_id } }))) throw notFound();
}
async function ensureFree(
  db: DbLike,
  b: fm_books,
  s: Pick<fm_snapshots, 'editorial' | 'episode' | 'season'>,
  kind: string,
) {
  if (!['scouts', 'manager', 'quiz'].includes(kind)) return;
  const gate = gates(
    (await db.fm_rules.findMany({ where: { book_id: b.id } })) as Rule[],
    await rights(db, b.creator_id),
    s,
  );
  const allowed = (k: 'community' | 'profiles' | 'squad') =>
    (s.editorial as Edition).sections.includes(k) && !gate(k).length;
  if (!allowed('community') || (kind !== 'quiz' && !allowed('squad') && !allowed('profiles')))
    throw conflict('free');
}
async function openRound(db: DbLike, b: fm_books, s: fm_snapshots, r: Rules) {
  const a = s.content as Snapshot;
  await ensureFree(db, b, s, r.kind);
  if (new Date(r.deadline) <= new Date() || !s.release_at || s.release_at > new Date() || s.withdrawn_at)
    throw conflict('deadline');
  if (r.players.some((id) => !a.players.some((p) => p.id === id))) throw conflict('player');
  if (r.kind === 'scouts' || r.kind === 'manager') {
    if (
      (r.kind === 'scouts' ? r.players.length !== 3 : r.players.length < 5) ||
      !r.target ||
      r.target <= a.day ||
      !r.team ||
      !a.league
    )
      throw conflict('context');
    try {
      evaluate({ ...r, target: a.day }, a, a, []);
    } catch (e) {
      throw conflict((e as Error).message);
    }
  }
  if ((r.kind === 'board' || r.kind === 'quiz') && r.choices.length < 2) throw conflict('choices');
  if (r.kind === 'quiz' && (r.answer === undefined || !r.choices[r.answer])) throw conflict('choices');
  if ((r.kind !== 'sponsor' && (r.product || r.tier)) || (r.kind !== 'board' && r.members))
    throw conflict('free');
  if (b.archived) throw conflict('paused');
  if (
    r.guaranteed &&
    (r.kind !== 'sponsor' ||
      !r.tier ||
      r.allocation !== 'direct' ||
      !(await db.prices.count({
        where: {
          creator_id: b.creator_id,
          tier_id: r.tier,
          valid_until: null,
          valid_from: { lte: new Date() },
          model: 'fixed',
          amount_minor: { gt: 0 },
          tiers: { trial_days: null, status: 'published' },
        },
      })))
  )
    throw conflict('terms');
  if (r.kind === 'sponsor') {
    if (!r.players.length || !r.terms || (r.product && r.tier)) throw conflict('terms');
    await checkProducts(db, b.creator_id, {
      tier_id: r.tier ?? null,
      product_id: r.product ?? null,
      pass_id: null,
    });
    if (
      r.product &&
      (!(await db.prices.count({ where: { product_id: r.product, valid_until: null, model: 'fixed' } })) ||
        (await db.fm_rules.count({ where: { product_id: r.product } })))
    )
      throw conflict('terms');
  }
  if (
    r.proposal &&
    !(await db.fm_entries.count({
      where: { book_id: b.id, id: r.proposal, state: { in: ['approved', 'watch'] } },
    }))
  )
    throw notFound();
  const round = await db.fm_rounds.create({
    data: { book_id: b.id, snapshot_id: s.id, kind: r.kind, rules: r, closes_at: new Date(r.deadline) },
  });
  if (r.kind === 'board') {
    await db.$executeRaw`insert into fm_eligible(round_id,user_id) select ${round.id}::uuid,u.id from users u where u.status='active' and not u.is_guest and u.created_at<=${round.created_at} and
 (not ${r.members} or exists(select 1 from entitlements e where e.creator_id=${b.creator_id}::uuid and e.user_id=u.id and e.resource_type='tier' and e.starts_at<=${round.created_at} and (e.ends_at is null or e.ends_at>${round.created_at}) and e.revoked_at is null))`;
  }
  return { id: round.id };
}
async function resolve(
  db: DbLike,
  b: fm_books,
  round: fm_rounds,
  end: fm_snapshots,
  x: Extract<Cmd, { op: 'resolve' }>,
) {
  const r = round.rules as Rules;
  if (round.closes_at > new Date() || round.kind === 'sponsor' || end.withdrawn_at)
    throw conflict('deadline');
  const start = await db.fm_snapshots.findUniqueOrThrow({ where: { id: round.snapshot_id } });
  const answers = await db.fm_entries.findMany({ where: { round_id: round.id, kind: 'answer' } });
  const votes = answers.map((e) => e.body as Entry);
  let result: Result = { outcome: x.outcome, video: x.video, total: votes.length };
  if (r.kind === 'scouts' || r.kind === 'manager') {
    try {
      result = { ...result, ...evaluate(r, start.content as Snapshot, end.content as Snapshot, votes) };
    } catch (e) {
      throw conflict((e as Error).message);
    }
  } else if (r.kind === 'board') {
    const { winners, ...rest } = ballot(r, votes);
    result = { ...result, ...rest, choice: winners[0] };
    if (x.publish && !x.outcome) throw conflict('terms');
  } else result = { ...result, choice: r.answer, correct: votes.filter((v) => v.choice === r.answer).length };
  if (round.published_at) {
    if (round.resolved_id !== end.id) throw conflict('confirm');
    return { result: round.result };
  }
  if (x.publish && (!end.release_at || end.release_at > new Date())) throw conflict('private');
  await db.fm_rounds.update({
    where: { id: round.id },
    data: { resolved_id: end.id, result, published_at: x.publish ? new Date() : null },
  });
  if (x.publish) {
    await db.fm_results.create({ data: { round_id: round.id, start_id: start.id, end_id: end.id, result } });
    await db.$executeRaw`insert into fm_notices(user_id,book_id,kind,event_key) select e.user_id,e.book_id,'result',${round.id} from fm_entries e join fm_readers f on f.user_id=e.user_id and e.book_id=f.book_id where e.round_id=${round.id}::uuid and 'result'=any(f.topics) and not f.blocked on conflict do nothing`;
    if (x.broadcast) {
      if (x.entry && !answers.some((a) => a.id === x.entry)) throw notFound();
      const data = end.content as Snapshot;
      const winner =
        result.winners?.map((id) => data.players.find((p) => p.id === id)?.name).join(' · ') ??
        r.choices[result.choice ?? -1] ??
        '';
      await queue(
        db,
        b.creator_id,
        'result-' + round.id,
        {
          kind: r.kind,
          title: r.title,
          text: [winner, result.percent == null ? '' : result.percent.toFixed(1) + ' %', x.outcome]
            .filter(Boolean)
            .join(' · '),
          day: data.day,
        },
        end.id,
        x.entry,
      );
    }
  }
  return { result };
}

async function affectedBuyers(db: DbLike, creator_id: string, s: fm_snapshots) {
  const rules = (await db.fm_rules.findMany({ where: { book_id: s.book_id } })) as Rule[];
  const pick = scopeRules(rules, s);
  const relevant = (s.editorial as Edition).sections.flatMap((k) => pick(k));
  const now = new Date();
  const matches = await db.entitlements.findMany({
    where: {
      creator_id,
      revoked_at: null,
      starts_at: { lte: now },
      AND: [
        { OR: [{ ends_at: null }, { ends_at: { gt: now } }] },
        {
          OR: [
            {
              resource_type: 'tier',
              resource_id: relevant.some((r) => r.audience === 'member' || r.audience === 'follow')
                ? undefined
                : { in: relevant.flatMap((r) => r.tier_id ?? []) },
            },
            { resource_type: 'product', resource_id: { in: relevant.flatMap((r) => r.product_id ?? []) } },
            { resource_type: 'pass', resource_id: { in: relevant.flatMap((r) => r.pass_id ?? []) } },
          ],
        },
      ],
    },
    distinct: ['user_id'],
    select: { user_id: true },
  });
  const seats = await db.fm_seats.findMany({
    where: {
      fm_rounds: { snapshot_id: s.id },
      status: 'active',
      until_at: { gt: now },
      OR: [{ order_id: { not: null } }, { subscription_id: { not: null } }],
    },
    select: { user_id: true },
  });
  return new Set([...seats, ...matches].map((x) => x.user_id)).size;
}
export async function runCommand(db: DbLike, request: FastifyRequest, c: creators, x: Cmd) {
  const auth = requireCreator(request),
    creator_id = c.id;
  const permitted =
    x.op === 'import' || x.op === 'edit' || x.op === 'book'
      ? 'editorial'
      : x.op === 'moderate' || x.op === 'allocate'
        ? 'moderation'
        : x.op === 'rule'
          ? 'finance'
          : null;
  if (auth.team && (!permitted || !auth.team.roles.includes(permitted))) throw teamRoleRequired();
  if (!(await active(db))) throw conflict('paused');
  await audit(db, request, {
    actor_kind: 'creator',
    action: 'football.' + x.op,
    target_type: 'fm',
    target_id: 'book' in x && x.book ? x.book : creator_id,
    creator_id,
  });
  if (x.op === 'enable') {
    await db.fm_studios.upsert({
      where: { creator_id },
      create: { creator_id, enabled: x.enabled },
      update: { enabled: x.enabled, ...(!x.enabled && { token_hash: null }) },
    });
    if (!x.enabled)
      await db.fm_stream.updateMany({
        where: { creator_id, shown_at: null },
        data: { shown_at: new Date() },
      });
    return {};
  }
  const studio = await db.fm_studios.findUnique({ where: { creator_id } });
  if (!studio?.enabled) throw notFound();
  if (x.op === 'overlay') {
    const token = x.action === 'rotate' ? createToken() : undefined;
    if (x.action === 'skip' && studio.next_at <= new Date()) {
      const first = await db.fm_stream.findFirst({
        where: { creator_id, shown_at: null },
        orderBy: { id: 'asc' },
      });
      if (first) await db.fm_stream.update({ where: { id: first.id }, data: { shown_at: new Date() } });
    }
    if (x.action === 'test')
      await queue(db, creator_id, createToken(), {
        kind: 'test',
        title: 'Ovateo',
        text: 'Football Manager · OBS',
      });
    await db.fm_studios.update({
      where: { creator_id },
      data: {
        token_hash: token ? hashToken(token) : undefined,
        paused: x.action === 'pause' ? true : x.action === 'resume' ? false : undefined,
        next_at: x.action === 'skip' || x.action === 'pause' ? new Date() : undefined,
        overlay: x.design,
      },
    });
    return { token };
  }
  const b = x.book ? await db.fm_books.findFirst({ where: { id: x.book, creator_id } }) : null;
  if (x.book && !b) throw notFound();
  if (x.op === 'book') {
    if (x.input.cover) await requireOwnImage(db, creator_id, 'cover', x.input.cover);
    if (b && b.slug !== x.input.slug) throw conflict('slug');
    if (
      await db.fm_books.count({
        where: { creator_id, slug: x.input.slug, NOT: b ? { id: b.id } : undefined },
      })
    )
      throw conflict('slug');
    if (x.input.featured)
      await db.fm_books.updateMany({ where: { creator_id, featured: true }, data: { featured: false } });
    const saved = b
      ? await db.fm_books.update({ where: { id: b.id }, data: x.input })
      : await db.fm_books.create({ data: { creator_id, ...x.input } });
    return { id: saved.id };
  }
  if (!b) throw notFound();
  const book_id = b.id;
  const stand = async (id: string) => {
    const s = await db.fm_snapshots.findFirst({ where: { id, book_id } });
    if (!s) throw notFound();
    return s;
  };
  if (x.op === 'archive') {
    await db.fm_books.update({ where: { id: book_id }, data: { archived: x.archived } });
    return {};
  }
  if (x.op === 'import') {
    if (!x.confirm || b.archived || x.packet.world === 'unconfirmed') throw conflict('confirm');
    const data = x.packet;
    const prior = await db.fm_snapshots.findFirst({
      where: { book_id, withdrawn_at: null },
      orderBy: { id: 'desc' },
    });
    if (prior && prior.world !== data.world) throw conflict('world');
    const prev = await db.fm_snapshots.findFirst({
      where: { book_id, withdrawn_at: null, game_day: { lte: new Date(data.day) } },
      orderBy: [{ game_day: 'desc' }, { id: 'desc' }],
    });
    const diff = changes(prev?.content as Snapshot | undefined, data);
    const confirmed = new Set(x.identity);
    if (
      diff.conflicts.some((id) => !confirmed.has(id)) ||
      diff.references.some((item) => !confirmed.has(item.value))
    )
      throw conflict('identity');
    const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const known = await db.fm_snapshots.findFirst({ where: { book_id, digest } });
    if (known) return { id: known.id, duplicate: true };
    const old = x.correct ? await stand(x.correct) : null;
    if (
      old &&
      (!x.reason ||
        old.episode !== x.episode ||
        old.season !== data.season ||
        old.withdrawn_at ||
        old.game_day.getTime() !== Date.parse(data.day))
    )
      throw conflict('confirm');
    const revision = old
      ? 1 +
        ((
          await db.fm_snapshots.aggregate({
            where: { book_id, lineage: old.lineage },
            _max: { revision: true },
          })
        )._max.revision ?? 0)
      : 1;
    // A normal import inherits the design, never unpublished text or private player photos.
    const previousEdition = prev?.editorial as Edition | undefined;
    const inherited =
      !old && prev && previousEdition?.portraitStyle?.carry
        ? carryPictures(prev.content as Snapshot, data, previousEdition).portraitStyle
        : undefined;
    const created = await db.fm_snapshots.create({
      data: {
        book_id,
        packet_bytes: Buffer.byteLength(JSON.stringify(data)),
        content: data,
        digest,
        world: data.world,
        season: data.season,
        episode: x.episode,
        game_day: new Date(data.day),
        lineage: old?.lineage,
        revision,
        editorial: {
          ...edition.parse(old?.editorial ?? {}),
          ...(old
            ? carryPictures(old.content as Snapshot, data, old.editorial as Edition)
            : { portraitStyle: inherited }),
          // A corrected packet can have different identities. Review again before release.
          photoSelection: undefined,
          correction: x.reason,
        },
      },
    });
    return { id: created.id };
  }
  if (x.op === 'edit') {
    const s = await stand(x.stand);
    if (x.input.cover) await requireOwnImage(db, creator_id, 'cover', x.input.cover);
    if (x.input.thumbnail) await requireOwnImage(db, creator_id, 'cover', x.input.thumbnail);
    const { ground, portraits = [], favourites = [], venues = [] } = x.input;
    const snapshot = s.content as Snapshot;
    const roster = new Set(snapshot.players.map((p) => p.id));
    if (x.input.photoSelection?.length) {
      const choices = new Set(matchTeam(snapshot)?.map((p) => p.image));
      if (x.input.photoSelection.some((id) => !choices.has(id))) throw notFound();
    }
    if (venues.some((v) => !snapshot.matches.some((m) => m.stadium === v.stadium && m.home === v.home)))
      throw notFound();
    if (
      portraits.some((p) => !roster.has(p.player)) ||
      favourites.some((id) => !roster.has(id)) ||
      x.input.portraitStyle?.overrides.some((o) => !roster.has(o.player))
    )
      throw notFound();
    const pictures = new Set(
      [
        ground?.crest,
        ground?.stadiumPhoto,
        ground?.trainingPhoto,
        ...portraits.map((p) => p.image),
        ...(x.input.portraitStyle?.custom ?? []),
        ...venues.map((v) => v.image),
      ].filter((v): v is string => !!v),
    );
    if (
      pictures.size &&
      (await db.media_assets.count({
        where: {
          creator_id,
          id: { in: [...pictures] },
          purpose: 'public_image',
          kind: 'image',
          status: 'ready',
          deleted_at: null,
        },
      })) !== pictures.size
    )
      throw notFound();
    if (
      JSON.stringify(x.input.paperQuotes ?? []) !== JSON.stringify((s.editorial as Edition).paperQuotes ?? [])
    ) {
      if (auth.team) throw teamRoleRequired();
      const ids = x.input.paperQuotes ?? [];
      if (
        ids.length &&
        (await db.fm_entries.count({
          where: {
            book_id,
            id: { in: ids },
            approval: true,
            kind: { in: ['proposal', 'transfer', 'legend', 'answer'] },
            body: { path: ['paperConsent'], equals: true },
          },
        })) !== ids.length
      )
        throw conflict('consent');
    }
    if (x.input.question !== (s.editorial as Edition).question) {
      if (auth.team) throw teamRoleRequired();
      if (
        x.input.question &&
        !(await db.forum_threads.count({
          where: {
            id: x.input.question,
            creator_id,
            type: 'questions',
            deleted_at: null,
            status: 'visible',
            forums: { deleted_at: null },
          },
        }))
      )
        throw notFound();
    }
    if (s.withdrawn_at) throw notFound();
    if (s.scheduled_at) throw conflict('draft');
    if ((s.release_at || s.revision > 1) && x.episode !== s.episode) throw conflict('confirm');
    if (s.release_at) {
      const draft = await db.fm_snapshots.findFirst({
        where: { book_id, lineage: s.lineage, release_at: null, withdrawn_at: null },
      });
      if (draft) throw conflict('draft');
      const { id: _, ...row } = s;
      const high = await db.fm_snapshots.aggregate({
        where: { book_id, lineage: s.lineage },
        _max: { revision: true },
      });
      const saved = await db.fm_snapshots.create({
        data: {
          ...row,
          revision: (high._max.revision ?? s.revision) + 1,
          release_at: null,
          replaces_id: null,
          scheduled_at: null,
          schedule_error: null,
          digest: createToken(),
          content: s.content as Prisma.InputJsonValue,
          editorial: x.input,
          episode: x.episode,
        },
      });
      return { id: saved.id };
    }
    await db.fm_snapshots.update({ where: { id: s.id }, data: { episode: x.episode, editorial: x.input } });
    return { id: s.id };
  }
  if (x.op === 'review') {
    const next = await stand(x.stand);
    if (next.withdrawn_at) throw conflict('confirm');
    if (next.release_at) return { affected: await affectedBuyers(db, creator_id, next) };
    const old = await db.fm_snapshots.findFirst({
      where: { book_id, lineage: next.lineage, release_at: { not: null }, withdrawn_at: null },
    });
    return { changes: old ? await correct(db, b, old, next, true) : [] };
  }
  if (x.op === 'unschedule') {
    const updated = await db.fm_snapshots.updateMany({
      where: { book_id, id: x.stand, release_at: null, scheduled_at: { not: null }, withdrawn_at: null },
      data: { scheduled_at: null, replaces_id: null, schedule_error: null },
    });
    if (!updated.count) throw conflict('confirm');
    return { id: x.stand };
  }
  if (x.op === 'withdraw' || x.op === 'release') {
    const s = await stand(x.stand);
    if (s.withdrawn_at) throw notFound();
    if (x.op === 'withdraw') {
      if (!x.confirm) throw conflict('confirm');
      const affected = await affectedBuyers(db, creator_id, s);
      if (affected && affected !== x.affected) throw conflict('confirm');
      await db.fm_snapshots.update({ where: { id: s.id }, data: { withdrawn_at: new Date() } });
      await db.fm_stream.updateMany({
        where: { snapshot_id: s.id, shown_at: null },
        data: { shown_at: new Date() },
      });
      return {};
    }
    if (s.release_at || s.scheduled_at) return { id: s.id };
    if (!(s.editorial as Edition).sections.length) throw conflict('confirm');
    const when = x.at ? new Date(x.at) : new Date();
    const old = await db.fm_snapshots.findFirst({
      where: { book_id, lineage: s.lineage, release_at: { not: null }, withdrawn_at: null },
    });
    if (old) {
      if (!x.confirm || old.revision >= s.revision || old.release_at! > when) throw conflict('confirm');
      for (const row of await db.fm_rounds.findMany({
        where: { book_id, snapshot_id: old.id, closes_at: { gt: new Date() } },
      }))
        await ensureFree(db, b, s, row.kind);
      if (when.getTime() > Date.now()) {
        await correct(db, b, old, s, true);
        if (
          await db.fm_snapshots.count({
            where: { book_id, lineage: s.lineage, scheduled_at: { not: null }, withdrawn_at: null },
          })
        )
          throw conflict('draft');
        await db.fm_snapshots.update({
          where: { id: s.id },
          data: { scheduled_at: when, replaces_id: old.id, schedule_error: null },
        });
        return { id: s.id };
      }
      await correct(db, b, old, s);
    }
    await db.fm_snapshots.update({ where: { id: s.id }, data: { release_at: when, schedule_error: null } });
    return { id: s.id };
  }
  if (x.op === 'rule') {
    const r = x.input;
    await checkProducts(db, creator_id, r);
    if (r.audience === 'offer' && !r.product_id && !r.tier_id && !r.pass_id) throw conflict('terms');
    if (
      r.product_id &&
      (await db.fm_rounds.count({
        where: { kind: 'sponsor', rules: { path: ['product'], equals: r.product_id } },
      }))
    )
      throw conflict('terms');
    const key = { book_id, episode: r.episode, season: r.season, section: r.section };
    const previous = await db.fm_rules.findFirst({ where: key });
    if (
      previous?.product_id &&
      previous.product_id !== r.product_id &&
      (await db.entitlements.count({ where: { resource_id: previous.product_id, revoked_at: null } }))
    )
      throw conflict('buyers');
    await db.fm_rules.upsert({
      where: { book_id_section_season_episode: key },
      create: { book_id, ...r },
      update: r,
    });
    for (const row of await db.fm_rounds.findMany({
      where: { book_id, kind: { in: ['manager', 'scouts', 'quiz'] }, closes_at: { gt: new Date() } },
    })) {
      const source = await db.fm_snapshots.findUniqueOrThrow({
        where: { id: row.snapshot_id },
        select: { episode: true, season: true, editorial: true },
      });
      await ensureFree(db, b, source, row.kind);
    }
    return {};
  }
  if (x.op === 'round') return openRound(db, b, await stand(x.stand), x.input);
  if (x.op === 'resolve') {
    await db.$queryRaw`select id from fm_rounds where id=${x.round}::uuid and book_id=${book_id}::uuid for update`;
    const r = await db.fm_rounds.findFirst({ where: { id: x.round, book_id } });
    if (!r) throw notFound();
    return resolve(db, b, r, await stand(x.stand), x);
  }
  if (x.op === 'moderate') {
    const e = await db.fm_entries.findFirst({ where: { book_id, id: x.entry } });
    if (!e || e.kind === 'lineup') throw notFound();
    if (
      e.round_id &&
      e.kind === 'answer' &&
      (await db.fm_rounds.count({
        where: { id: e.round_id, OR: [{ kind: 'board' }, { closes_at: { gt: new Date() } }] },
      }))
    )
      throw notFound();
    if (x.state === 'blocked') {
      await db.fm_readers.updateMany({ where: { book_id, user_id: e.user_id }, data: { blocked: true } });
      await db.fm_entries.updateMany({
        where: { book_id, user_id: e.user_id },
        data: { state: 'hidden', approval: false, share_hash: null },
      });
      return {};
    }
    const data = e.body as Entry;
    const linkedPlayer = data.player ?? x.player;
    if (x.state === 'signed' && e.kind !== 'transfer') throw conflict('terms');
    if (
      x.state === 'signed' &&
      (!x.stand ||
        !linkedPlayer ||
        !((await stand(x.stand)).content as Snapshot).transfers.some((t) => t.player === linkedPlayer))
    )
      throw conflict('player');
    if (['declined', 'deferred', 'merged'].includes(x.state) && !x.note) throw conflict('terms');
    const decision = !['approved', 'hidden'].includes(x.state);
    if (decision) {
      if (!['transfer', 'proposal', 'legend'].includes(e.kind)) throw conflict('terms');
      const evidence = await stand(x.stand ?? e.snapshot_id);
      const original = await stand(e.snapshot_id);
      if (
        evidence.episode < original.episode ||
        evidence.game_day < original.game_day ||
        evidence.withdrawn_at ||
        !evidence.release_at ||
        evidence.release_at > new Date()
      )
        throw conflict('private');
      if (x.state === 'merged') {
        if (!x.target || x.target === e.id) throw conflict('terms');
        const target = await db.fm_entries.findFirst({
          where: { id: x.target, book_id, kind: e.kind, approval: true, state: 'approved' },
        });
        if (!target) throw conflict('terms');
        const destination = await stand(target.snapshot_id);
        if (
          destination.withdrawn_at ||
          !destination.release_at ||
          destination.release_at > new Date() ||
          destination.episode > evidence.episode ||
          destination.game_day > evidence.game_day
        )
          throw conflict('private');
        if (
          await db.fm_decisions.count({
            where: { book_id, OR: [{ target_id: e.id }, { entry_id: target.id, status: 'merged' }] },
          })
        )
          throw conflict('terms');
      }
      const row = {
        target_id: x.state === 'merged' ? x.target : null,
        player: x.state === 'signed' ? linkedPlayer : null,
        entry_id: e.id,
        book_id,
        snapshot_id: evidence.id,
        status: x.state,
        note: x.note,
        video: x.video ?? '',
      };
      if (!(await db.fm_decisions.count({ where: row }))) await db.fm_decisions.create({ data: row });
    }
    await db.fm_entries.update({
      where: { id: e.id },
      data: {
        state: decision ? 'approved' : x.state,
        approval: x.state !== 'hidden',
        updated_at: new Date(),
      },
    });
    return {};
  }
  if (x.op === 'allocate') {
    const seat = await db.fm_seats.findFirst({
      where: { id: x.seat, fm_rounds: { book_id }, status: { in: ['application', 'wait'] } },
      include: { fm_rounds: true },
    });
    if (!seat || b.archived) throw notFound();
    const source = await stand(seat.fm_rounds.snapshot_id);
    if (!source.release_at || source.release_at > new Date() || source.withdrawn_at) throw notFound();
    const rule = seat.fm_rounds.rules as Rules;
    const eligible =
      !rule.tier || (await rights(db, creator_id, seat.user_id)).grants.has('tier:' + rule.tier);
    if (!eligible && !rule.guaranteed) throw conflict('eligibility');
    try {
      await reserveSeat(db, seat.fm_rounds, seat.user_id, seat.player, true, !eligible);
    } catch (e) {
      if (e instanceof Capacity) throw conflict('capacity');
      throw e;
    }
    return {};
  }
  if (x.op === 'signal') {
    const s = await stand(x.stand);
    if (s.withdrawn_at) throw notFound();
    if (x.entry && !(await db.fm_entries.count({ where: { id: x.entry, book_id, snapshot_id: s.id } })))
      throw notFound();
    if (
      x.poll &&
      (x.kind !== 'board' ||
        !(await db.fm_rounds.count({
          where: {
            id: x.poll,
            snapshot_id: s.id,
            book_id,
            kind: 'board',
            published_at: null,
            closes_at: { gt: new Date() },
            rules: { path: ['secret'], equals: false },
          },
        })))
    )
      throw conflict('private');
    await queue(
      db,
      creator_id,
      [s.id, x.kind, x.entry ?? '', x.poll ?? '', x.title, x.text].join('/'),
      { kind: x.kind, title: x.title, text: x.text, day: frame(s).day, poll: x.poll },
      s.id,
      x.entry,
    );
    return {};
  }
  if (x.op === 'challenge') {
    if (
      !(await db.fm_books.count({
        where: {
          id: x.guest,
          creator_id: { not: creator_id },
          fm_studios: { enabled: true, creators: { status: 'published' } },
          fm_snapshots: { some: published() },
        },
      }))
    )
      throw notFound();
    await db.fm_challenges.create({ data: { host_id: book_id, guest_id: x.guest, rules: x.rules } });
    return {};
  }
  const changed = await db.fm_challenges.updateMany({
    where: {
      id: x.challenge,
      ...(x.action === 'accepted'
        ? { guest_id: book_id, status: 'invited' }
        : { OR: [{ guest_id: book_id }, { host_id: book_id }] }),
    },
    data: { status: x.action },
  });
  if (!changed.count) throw notFound();
  return {};
}

async function correct(db: DbLike, b: fm_books, old: fm_snapshots, next: fm_snapshots, review = false) {
  try {
    return await correctFootball(db, b, old, next, review);
  } catch (err) {
    if (err instanceof CorrectionError) throw conflict(err.message);
    throw err;
  }
}
