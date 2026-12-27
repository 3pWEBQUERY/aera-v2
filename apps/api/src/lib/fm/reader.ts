import { hashToken } from '@aera/core/tokens';
import {
  points,
  viewEnabled,
  type Challenge,
  type Entry,
  type PublicEntry,
  type Frame,
  type Rule,
  type Edition,
  type Magazine,
  type Reader,
  type Result,
  type Round,
  type Rules,
  type Seat,
  type Section,
} from '@aera/core/fm';
import type { DbLike, fm_entries, fm_rounds, fm_seats, Prisma } from '@aera/db';
import { hasAnalyticsConsent } from '../consent';
import { notFound } from '../problem';
import { historySlice, lineupHistory } from './history';
import { matchTeam, teamImages } from './team-art';
import {
  bookView,
  byDate,
  date,
  filterFrame,
  frame as snapshotFrame,
  offers,
  publicBook,
  retainedProducts,
  published,
  rights,
  gates,
  windowIds,
} from './access';

export function entryView(e: fm_entries, user?: string, staff = false): PublicEntry {
  const body = e.body as Entry,
    mine = e.user_id === user;
  return {
    id: e.id,
    body:
      staff || mine
        ? body
        : {
            ...body,
            name: body.consent && e.approval ? body.name : '',
            showMembership: undefined,
            paperConsent: undefined,
          },
    kind: e.kind,
    state: e.state,
    parent_id: e.parent_id,
    created_at: e.created_at.toISOString(),
    mine,
    approval: e.approval,
    round_id: e.round_id,
    snapshot_id: e.snapshot_id,
  };
}
export function seatView(s: fm_seats): Seat {
  return {
    id: s.id,
    round_id: s.round_id,
    player: s.player,
    status: s.until_at < new Date() && ['active', 'reserved'].includes(s.status) ? 'ended' : s.status,
    created_at: s.created_at.toISOString(),
    until_at: s.until_at.toISOString(),
  };
}
export function roundSection(kind: string): Section | null {
  return kind === 'board' ? 'board' : kind === 'sponsor' ? 'sponsors' : 'community';
}
export async function roundViews(
  db: DbLike,
  rows: fm_rounds[],
  user: string | undefined,
  visible: Set<string>,
  staff = false,
) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [entries, eligible, seats] = await Promise.all([
    db.fm_entries.findMany({ where: { round_id: { in: ids }, kind: 'answer' } }),
    user ? db.fm_eligible.findMany({ where: { round_id: { in: ids }, user_id: user } }) : [],
    db.fm_seats.findMany({
      where: { round_id: { in: ids }, slot: { not: null }, until_at: { gt: new Date() } },
    }),
  ]);
  const participants = new Map<string, number>();
  return rows.map((r) => {
    const rules = { ...(r.rules as Rules) },
      answers = entries.filter((e) => e.round_id === r.id);
    const mine = answers.find((e) => e.user_id === user);
    const shown = staff || !!(r.published_at && r.resolved_id && visible.has(r.resolved_id));
    const result = shown ? (r.result as Result | null) : null;
    const scored = (shown && ['manager', 'quiz', 'scouts'].includes(r.kind) ? answers : []).map((e) => {
      const body = e.body as Entry;
      const score =
        r.kind === 'quiz'
          ? Number(body.choice === rules.answer)
          : r.kind === 'manager'
            ? points(result?.scores ?? [], body, rules.captain)
            : Number(result?.winners?.includes(body.player ?? ''));
      const name = e.approval && body.consent ? body.name : '';
      if ((name || e.user_id === user) && !participants.has(e.user_id))
        participants.set(e.user_id, participants.size + 1);
      return {
        name,
        mine: e.user_id === user,
        points: score,
        team:
          r.kind === 'manager' && (e.user_id === user || (name && body.publishTeam))
            ? { players: body.players, captain: body.captain }
            : undefined,
        participant: participants.get(e.user_id) ?? 0,
      };
    });
    const best = scored.reduce((n, x) => Math.max(n, x.points), 0);
    let position = 0;
    const ranked = scored
      .sort((a, b) => b.points - a.points)
      .flatMap((x, i) => {
        if (i === 0 || scored[i - 1]!.points !== x.points) position = i + 1;
        return x.mine || x.name ? [{ ...x, rank: position, winner: best > 0 && x.points === best }] : [];
      });
    if (!staff && !shown) delete rules.answer;
    const occupied: Record<string, number> = {};
    for (const s of seats.filter((s) => s.round_id === r.id))
      occupied[s.player] = (occupied[s.player] ?? 0) + 1;
    const view: Round = {
      id: r.id,
      rules,
      snapshot_id: r.snapshot_id,
      created_at: r.created_at.toISOString(),
      resolved_id: shown ? r.resolved_id : null,
      published_at: shown ? (r.published_at?.toISOString() ?? null) : null,
      result,
      occupied,
      live:
        rules.kind === 'board' && !rules.secret && !r.published_at
          ? rules.choices.map((_, i) => answers.filter((e) => (e.body as Entry).choice === i).length)
          : undefined,
      participants: staff || shown ? answers.length : undefined,
      mine: mine ? entryView(mine, user) : undefined,
      eligible: r.kind !== 'board' || eligible.some((e) => e.round_id === r.id),
      ranking: shown && ['manager', 'quiz', 'scouts'].includes(r.kind) ? ranked : undefined,
    };
    return view;
  });
}

export async function comparisons(
  db: DbLike,
  book_id: string,
  frames: Frame[],
  staff = false,
  user?: string,
): Promise<Challenge[]> {
  const rows = await db.fm_challenges.findMany({
    where: { OR: [{ host_id: book_id }, { guest_id: book_id }], ...(!staff && { status: 'accepted' }) },
  });
  const out: Challenge[] = [];
  for (const row of rows) {
    const r = row.rules as Challenge['rules'];
    if (
      !staff &&
      !frames.some((f) => f.day === r.day && f.season === r.season && f.editorial.sections.includes('season'))
    )
      continue;
    const results: NonNullable<Challenge['results']> = [];
    if (row.status === 'accepted')
      for (const id of [row.host_id, row.guest_id]) {
        const b = await db.fm_books.findFirst({
          where: { id, fm_studios: { enabled: true, creators: { status: 'published' } } },
          include: { fm_rules: true, fm_studios: { include: { creators: { select: { handle: true } } } } },
        });
        if (!b) continue;
        const source = await db.fm_snapshots.findFirst({
          where: { book_id: id, ...published(), season: r.season, game_day: new Date(r.day) },
          orderBy: { id: 'desc' },
        });
        if (!source) continue;
        // Both careers have independent episode limits, even on a public challenge.
        if (!staff) {
          if (id === book_id && !frames.some((f) => f.id === source.id)) continue;
          if (user && id !== book_id) {
            const progress = await db.fm_readers.findUnique({
              where: { book_id_user_id: { book_id: id, user_id: user } },
              select: { episode: true },
            });
            if (progress?.episode != null && source.episode > progress.episode) continue;
          }
        }
        const f = filterFrame(source, b.fm_rules as Rule[], await rights(db, b.creator_id));
        if (!f || !f.editorial.sections.includes('season') || f.data.game !== r.game) continue;
        const t = f.data.tables.find((t) => t.team === f.data.team && t.competition === f.data.league);
        results.push({
          name: b.title,
          url: '/c/' + b.fm_studios.creators.handle + '/vereinsheft/' + b.slug + '?stand=' + source.lineage,
          score: t?.[r.metric === 'goals' ? 'for' : r.metric] ?? null,
        });
      }
    if (staff || results.length === 2)
      out.push({
        id: row.id,
        status: row.status,
        host_id: row.host_id,
        guest_id: row.guest_id,
        rules: r,
        results: results.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
      });
  }
  return out;
}

export async function magazine(
  db: DbLike,
  book_id: string,
  user: string | undefined,
  query: {
    q?: string;
    episode?: number;
    stand?: string;
    share?: string;
    preview?: string;
    draft?: string;
    proof?: 'portraits';
    season?: string;
    vs?: string;
    history?: Section | 'development' | 'datacenter';
    player?: string;
  } = {},
): Promise<Magazine> {
  const b = await publicOrPreview(db, book_id, query.preview, user);
  const c = b.fm_studios.creators;
  const retained = c.status === 'deleted';
  if (retained && (query.preview || query.share || !user)) throw notFound();
  const [baseRights, reader, rules] = await Promise.all([
    rights(db, c.id, user, query.preview),
    user ? db.fm_readers.findUnique({ where: { book_id_user_id: { book_id, user_id: user } } }) : null,
    db.fm_rules.findMany({ where: { book_id } }) as Promise<Rule[]>,
  ]);
  const access = retained
    ? { ...baseRights, retained: new Set(await retainedProducts(db, c.id, user!)) }
    : baseRights;
  const max = Math.min(query.episode ?? 2147483647, reader?.episode ?? 2147483647);
  const where: Prisma.fm_snapshotsWhereInput = {
    book_id,
    episode: { lte: max },
    ...(query.preview && query.draft ? { OR: [published(), { id: query.draft }] } : published()),
  };
  const all = await db.fm_snapshots.findMany({
    where,
    select: {
      packet_bytes: true,
      episode: true,
      game_day: true,
      id: true,
      season: true,
      lineage: true,
      editorial: true,
      revision: true,
    },
    orderBy: [...byDate],
  });
  const versions = new Map<string, (typeof all)[number]>();
  for (const s of all) if ((versions.get(s.lineage)?.revision ?? 0) < s.revision) versions.set(s.lineage, s);
  const list = Array.from(versions.values()).sort(
    (a, b) =>
      a.game_day.getTime() - b.game_day.getTime() ||
      a.episode - b.episode ||
      a.lineage.localeCompare(b.lineage),
  );
  const stop = query.stand
    ? list.findIndex((s) => s.lineage === query.stand || s.id === query.stand)
    : list.length - 1;
  if (stop < 0) throw notFound();
  const last = list[stop]!;
  // The query already respects both episode limits. Never add later titles, dates
  // or results to the archive when the reader is looking at an earlier issue.
  const nextLineage =
    query.stand && !query.share
      ? list.slice(stop + 1).find((s) => {
          const gate = gates(rules, access, s);
          return (s.editorial as Edition).sections.some((k) => !gate(k).length);
        })?.lineage
      : undefined;
  const scope = list.slice(0, stop + 1).filter((s) => !query.stand || s.episode <= last.episode);
  const locked: Magazine['locked'] = [];
  const ids: string[] = [];
  const index: Magazine['index'] = [];
  const archive: Magazine['archive'] = [];
  const term = query.q?.normalize('NFC').toLocaleLowerCase();
  const archiveIds = new Set<string>();

  for (const s of scope) {
    const e = s.editorial as Edition;
    const gate = gates(rules, access, s);
    const denied = new Set(e.sections.flatMap((k) => gate(k)));
    for (const rule of denied)
      if (
        !locked.some(
          (l) => l.section === rule.section && l.episode === rule.episode && l.season === rule.season,
        )
      )
        locked.push({
          issue: s.episode,
          section: rule.section,
          season: rule.season,
          episode: rule.episode,
          audience: rule.audience,
          tier_id: rule.tier_id,
          pass_id: rule.pass_id,
          product_id: rule.product_id,
          terms: rule.terms,
          teaser: e.teaser,
        });
    if (!e.sections.some((k) => !gate(k).length)) continue;
    index.push({
      id: s.id,
      episode: s.episode,
      day: date(s.game_day),
      season: s.season,
      lineage: s.lineage,
      intermediate: e.intermediate,
    });
    if (query.season && s.season !== query.season) continue;
    ids.push(s.id);
    if (!e.sections.includes('archive') || gate('archive').length) continue;
    archiveIds.add(s.id);
    const headline = e.sections.includes('cover') && !gate('cover').length ? e.headline : '';
    archive.push({
      ...index.at(-1)!,
      revision: s.revision,
      headline,
      correction: e.correction,
      video: e.video,
      thumbnail: !retained && e.video ? e.thumbnail : undefined,
    });
  }
  if (retained && (!ids.length || (query.stand && !ids.includes(last.id)))) throw notFound();
  const chosen = new Set(ids);
  const records = await db.fm_snapshots.findMany({
    where: { ...where, id: { in: windowIds(scope.filter((s) => chosen.has(s.id))) } },
    orderBy: [...byDate],
  });
  records.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const current = records.flatMap((s) => filterFrame(s, rules, access) ?? []);
  // Choose a comparison only from the authorised, dated archive. A deep link
  // cannot move the right edge of the reader's window.
  let comparison: Frame | undefined;
  if (query.vs) {
    const target = scope.find((s) => s.lineage === query.vs && archiveIds.has(s.id));
    if (!target || !current.at(-1)?.editorial.sections.includes('archive')) throw notFound();
    const row = await db.fm_snapshots.findFirst({ where: { ...where, id: target.id } });
    comparison = (row && filterFrame(row, rules, access)) ?? undefined;
    if (!comparison?.editorial.sections.includes('archive')) throw notFound();
  }
  const pool =
    (query.history === 'lineup' || query.share) && current.at(-1)?.editorial.sections.includes('lineup')
      ? lineupHistory()
      : undefined;
  if (pool) {
    const pending = scope.filter((s) => chosen.has(s.id));
    const existing = new Map(current.map((f) => [f.id, f]));
    while (pending.length) {
      const batch = windowIds(pending);
      pending.length -= batch.length;
      const missing = batch.filter((id) => !existing.has(id));
      const rows = missing.length
        ? await db.fm_snapshots.findMany({ where: { ...where, id: { in: missing } } })
        : [];
      for (const id of batch.reverse()) {
        const row = rows.find((r) => r.id === id);
        const f = existing.get(id) ?? (row && filterFrame(row, rules, access));
        if (f) pool.add(f);
      }
    }
  }
  const earlier: Frame[] = [];
  let historyLimited = false;
  const analysis =
    query.history === 'development' || query.history === 'datacenter' ? query.history : undefined;
  const area =
    query.history === 'development' ? 'profiles' : query.history === 'datacenter' ? 'squad' : query.history;
  if (
    area &&
    area !== 'lineup' &&
    !query.share &&
    (area !== 'profiles' || query.player || analysis === 'development') &&
    current.at(-1)?.editorial.sections.includes(area) &&
    (!analysis || viewEnabled(current.at(-1)!.editorial, analysis))
  ) {
    // Walk backwards in bounded batches. Retain just the section in use.
    const loaded = new Set(current.map((f) => f.id));
    const rest = scope.filter(
      (s) =>
        chosen.has(s.id) &&
        !loaded.has(s.id) &&
        (analysis !== 'datacenter' || s.season === current.at(-1)?.season) &&
        (!analysis || viewEnabled(s.editorial as Edition, analysis)),
    );
    const tracked = new Set<string>();
    if (area === 'community' || area === 'sponsors') {
      const subjects = await db.fm_rounds.findMany({
        where: { book_id, snapshot_id: { in: ids } },
        select: { rules: true },
      });
      for (const r of subjects) for (const id of (r.rules as Rules).players) tracked.add(id);
    }
    if (area === 'market') {
      const subjects = await db.fm_entries.findMany({
        where: { book_id, kind: 'transfer', snapshot_id: { in: ids } },
        select: { body: true },
      });
      for (const r of subjects) {
        const id = (r.body as Entry).player;
        if (id) tracked.add(id);
      }
      const links = await db.fm_decisions.findMany({
        where: { book_id, snapshot_id: { in: ids }, player: { not: null } },
        select: { player: true },
      });
      for (const r of links) if (r.player) tracked.add(r.player);
    }
    const roster = new Set<string>();
    const worldSeen = new Set<string>();
    const matches = new Set<string>();
    const tables = new Set<string>();
    const trim = (f: Frame) => {
      if (area === 'squad' && !analysis) {
        const starting = new Set(
          f.data.matches.flatMap((m) => m.events.filter((e) => e.type === 'start').map((e) => e.player)),
        );
        f.data.players = f.data.players.filter((p) => {
          const keep = starting.has(p.id) || !roster.has(p.id);
          roster.add(p.id);
          return keep;
        });
      }
      if (area === 'season' || area === 'world') {
        f.data.tables = f.data.tables.filter((row) => {
          if (area === 'season' && row.team === f.data.team && f.season === current.at(-1)?.season)
            return true;
          const k = JSON.stringify([f.season, row.competitionId ?? row.competition, row.team, row.stage]);
          if (tables.has(k)) return false;
          tables.add(k);
          return true;
        });
      }
      f.data.matches = f.data.matches.filter((m) => {
        if ((area === 'season' || analysis === 'datacenter') && f.season !== current.at(-1)?.season)
          return false;
        const k = JSON.stringify([f.season, m.id]);
        if (matches.has(k)) return false;
        matches.add(k);
        return true;
      });
    };
    for (const f of current.toReversed()) {
      if (!f.editorial.sections.includes(area)) continue;
      if (area === 'world')
        for (const r of f.data.stats)
          if (r.kind === 'league' && r.goals != null)
            worldSeen.add(JSON.stringify([f.season, r.team, r.player]));
      trim({ ...f, data: { ...f.data } });
    }
    let bytes = 0;
    while (rest.length && !historyLimited) {
      const batch = windowIds(rest);
      rest.length -= batch.length;
      const rows = await db.fm_snapshots.findMany({ where: { ...where, id: { in: batch } } });
      for (const row of rows.sort((a, b) => batch.indexOf(b.id) - batch.indexOf(a.id))) {
        const visible = filterFrame(row, rules, access);
        if (analysis && visible && !viewEnabled(visible.editorial, analysis)) continue;
        const f = visible && historySlice(visible, area, query.player, tracked, worldSeen, analysis);
        if (!f) continue;
        trim(f);
        if (f.portraitBackgrounds) {
          const ids = new Set(f.data.players.map((p) => p.id));
          f.portraitBackgrounds = Object.fromEntries(
            Object.entries(f.portraitBackgrounds).filter(([id]) => ids.has(id)),
          );
        }
        if (f.teamMatches)
          f.teamMatches = f.teamMatches.filter(
            (row) => !row.player || f.data.players.some((p) => p.id === row.player),
          );
        bytes += Buffer.byteLength(JSON.stringify(f));
        if (bytes > 4 * 1024 * 1024) {
          historyLimited = true;
          break;
        }
        earlier.push(f);
      }
    }
    earlier.reverse();
  }
  const frames = [...earlier, ...current];
  // Search only the reader projection. A private field cannot produce even an indirect hit.
  // Load older packets in bounded batches and return the small edition list only.
  const hits = new Set<string>();
  if (term) {
    const inspect = (f: Frame) => {
      if (!archiveIds.has(f.id) || !f.editorial.sections.includes('archive')) return;
      const haystack = JSON.stringify([f.editorial, f.data, f.episode]).normalize('NFC').toLocaleLowerCase();
      if (haystack.includes(term)) hits.add(f.id);
    };
    current.forEach(inspect);
    const loaded = new Set(current.map((f) => f.id));
    const rest = scope.filter((s) => archiveIds.has(s.id) && !loaded.has(s.id));
    while (rest.length) {
      const batch = windowIds(rest);
      rest.length -= batch.length;
      const rows = await db.fm_snapshots.findMany({ where: { ...where, id: { in: batch } } });
      for (const row of rows) {
        const f = filterFrame(row, rules, access);
        if (f) inspect(f);
      }
    }
  }
  if (retained) {
    for (const f of [...frames, ...(comparison ? [comparison] : [])]) {
      f.editorial.cover = null;
      f.editorial.thumbnail = null;
    }
    return {
      retained: true,
      book: bookView(b, c.handle),
      creator: { id: c.id, name: c.name, handle: c.handle, currency: c.default_currency },
      frames: current,
      earlier,
      historyLimited,
      comparison,
      lineupPool: pool?.view(),
      nextLineage,
      index,
      archive: term ? archive.filter((a) => hits.has(a.id)) : archive,
      locked: [],
      reader: reader ? { episode: reader.episode, saved: reader.saved, topics: [], favorite: false } : null,
      rounds: [],
      seats: [],
      entries: [],
      offers: [],
      challenges: [],
    };
  }
  const visible = new Set(frames.map((f) => f.id));
  const permitted = (id: string, k: Section) =>
    frames.some((f) => f.id === id && f.editorial.sections.includes(k));
  const rounds = await db.fm_rounds.findMany({
    where: { book_id, snapshot_id: { in: [...visible] } },
    orderBy: { created_at: 'desc' },
  });
  const open = rounds.filter((r) => {
    const k = roundSection(r.kind);
    if (k && !permitted(r.snapshot_id, k)) return false;
    return (
      !['scouts', 'manager'].includes(r.kind) ||
      permitted(r.snapshot_id, 'squad') ||
      permitted(r.snapshot_id, 'profiles')
    );
  });
  const views = await roundViews(db, open, user, visible);
  // A match report or a free cover alone never authorizes a paid result.
  for (const v of views) {
    const end = v.resolved_id;
    if (end) {
      const area = roundSection(v.rules.kind);
      if (
        (area && !permitted(end, area)) ||
        (['manager', 'scouts'].includes(v.rules.kind) &&
          !permitted(end, 'squad') &&
          !permitted(end, 'profiles'))
      ) {
        v.resolved_id = null;
        v.published_at = null;
        v.result = null;
        delete v.ranking;
        delete v.participants;
        delete v.rules.answer;
      }
    }
  }
  const raw = await db.fm_entries.findMany({
    where: {
      book_id,
      snapshot_id: { in: [...visible] },
      kind: { notIn: ['report', 'answer', 'lineup'] },
      OR: [
        { state: { in: ['approved', 'watch', 'signed', 'declined', 'implemented', 'deferred', 'merged'] } },
        ...(user ? [{ user_id: user }] : []),
      ],
    },
    orderBy: { created_at: 'desc' },
    take: 400,
  });
  const entries = raw
    .filter((e) => {
      const parent = e.parent_id ? raw.find((p) => p.id === e.parent_id) : e;
      return (
        parent &&
        permitted(
          e.snapshot_id,
          parent.kind === 'transfer' ? 'market' : parent.kind === 'name' ? 'sponsors' : 'board',
        ) &&
        permitted(
          parent.snapshot_id,
          parent.kind === 'transfer' ? 'market' : parent.kind === 'name' ? 'sponsors' : 'board',
        )
      );
    })
    .map((e) => entryView(e, user));
  if (entries.length) {
    const decisions = await db.fm_decisions.findMany({
      where: { book_id, entry_id: { in: entries.map((e) => e.id) }, snapshot_id: { in: [...visible] } },
      orderBy: { created_at: 'asc' },
    });
    for (const e of entries) {
      const area = e.kind === 'transfer' ? 'market' : 'board';
      e.decisions = decisions
        .filter(
          (d) =>
            d.entry_id === e.id &&
            permitted(d.snapshot_id, area) &&
            (d.status !== 'merged' ||
              (d.target_id && entries.some((other) => other.id === d.target_id && other.approval))),
        )
        .map((d) => ({
          target: d.target_id ?? undefined,
          player:
            d.player &&
            frames.find((f) => f.id === d.snapshot_id)?.data.players.some((p) => p.id === d.player)
              ? d.player
              : undefined,
          status: d.status,
          note: d.note,
          video: d.video,
          stand: d.snapshot_id,
        }));
      e.state = e.decisions.at(-1)?.status ?? e.state;
      const linked = e.decisions.findLast((d) => d.player)?.player;
      if (linked) e.body = { ...e.body, player: linked };
    }
  }
  if (b.founders && entries.length) {
    const early = await db.fm_readers.findMany({
      where: { book_id, blocked: false },
      select: { user_id: true },
      orderBy: { arrived_at: 'asc' },
      take: b.founder_limit,
    });
    const contributors = new Set(early.map((e) => e.user_id));
    const members = await db.$queryRaw<{ user_id: string }[]>`
       select a.user_id from subscriptions a join subscription_events e on e.subscription_id=a.id
        where a.creator_id=${c.id}::uuid and e.type='started' group by a.user_id
        order by min(e.occurred_at),a.user_id limit ${b.founder_limit}`;
    const founding = new Set(members.map((m) => m.user_id));
    const originals = new Map(raw.map((a) => [a.id, a]));
    for (const e of entries) {
      const item = originals.get(e.id)!;
      if (!e.body.name || !e.body.consent || !e.approval) continue;
      if (contributors.has(item.user_id)) e.founder = true;
      if ((item.body as Entry).showMembership && founding.has(item.user_id)) e.foundingMember = true;
    }
  }
  if (user) {
    const favorites = await db.fm_entries.findMany({
      where: { book_id, user_id: user, kind: 'lineup', snapshot_id: { in: [...(pool?.allowed ?? visible)] } },
    });
    entries.push(
      ...favorites
        .filter((e) => pool?.allowed.has(e.snapshot_id) ?? permitted(e.snapshot_id, 'lineup'))
        .map((e) => entryView(e, user)),
    );
  }
  const seats = user
    ? await db.fm_seats.findMany({
        where: { user_id: user, round_id: { in: open.map((r) => r.id) } },
        orderBy: { created_at: 'desc' },
      })
    : [];
  let shared: Entry | undefined;
  if (query.share) {
    const share = await db.fm_entries.findFirst({
      where: {
        book_id,
        kind: 'lineup',
        share_hash: hashToken(query.share),
        snapshot_id: { in: [...(pool?.allowed ?? [])] },
      },
    });
    if (!share || !pool?.allowed.has(share.snapshot_id)) throw notFound();
    const v = share.body as Entry;
    if (v.players.some((id) => !pool.players.has(id))) throw notFound();
    shared = {
      players: v.players,
      formation: v.formation,
      captain: v.captain,
      best: v.best,
      name: '',
      consent: false,
      quoted: false,
      text: '',
    };
  }
  const quotations: NonNullable<Magazine['quotations']> = [];
  const publishedIssue = current.at(-1);
  const paper =
    publishedIssue?.editorial.sections.includes('paper') && publishedIssue.editorial.paper
      ? (scope.find((r) => r.id === publishedIssue.id)?.editorial as Edition | undefined)
      : undefined;
  const beforePaper = (s: typeof last) =>
    !!publishedIssue && s.episode <= publishedIssue.episode && date(s.game_day) <= publishedIssue.day;
  const sources = paper?.paperPeriod
    ? index.filter(
        (item) =>
          item.season === publishedIssue!.season &&
          item.episode <= publishedIssue!.episode &&
          item.day <= publishedIssue!.day &&
          (paper.paperPeriod === 'season' || item.day.slice(0, 7) === publishedIssue!.day.slice(0, 7)) &&
          archiveIds.has(item.id),
      )
    : undefined;
  if (paper?.paperQuotes?.length) {
    const candidates = await db.fm_entries.findMany({
      where: {
        book_id,
        approval: true,
        state: 'approved',
        id: { in: paper.paperQuotes },
        kind: { in: ['proposal', 'transfer', 'legend', 'answer'] },
      },
      include: { fm_rounds: { select: { kind: true, resolved_id: true, published_at: true } } },
    });
    for (const id of paper.paperQuotes) {
      const candidate = candidates.find((c) => c.id === id);
      if (!candidate) continue;
      const body = candidate.body as Entry;
      if (!body.paperConsent || !body.text) continue;
      const section: Section =
        candidate.kind === 'transfer' ? 'market' : candidate.kind === 'answer' ? 'community' : 'board';
      const source = (id: string) =>
        scope.find(
          (s) =>
            s.id === id &&
            beforePaper(s) &&
            (s.editorial as Edition).sections.includes(section) &&
            !gates(rules, access, s)(section).length,
        );
      const s = source(candidate.snapshot_id);
      if (!s) continue;
      const round = candidate.fm_rounds;
      if (
        candidate.kind === 'answer' &&
        (!round?.published_at || round.kind === 'board' || !round.resolved_id || !source(round.resolved_id))
      )
        continue;
      quotations.push({
        text: body.text,
        name: body.consent ? body.name : undefined,
        section,
        lineage: s.lineage,
        episode: s.episode,
      });
    }
  }
  const products = [
    ...locked.flatMap((l) => [l.tier_id, l.product_id, l.pass_id]),
    ...views.flatMap((r) => [r.rules.product, r.rules.tier]),
  ].filter((x): x is string => !!x);
  if (user && locked.length && !query.preview && (await hasAnalyticsConsent(db, user)))
    await db.fm_previews.createMany({
      data: locked.map((l) => ({ user_id: user, book_id, episode: l.issue })),
      skipDuplicates: true,
    });
  // A proof belongs to this editor's current, unreleased draft only. The normal
  // guest projection, saved selection, PDFs and earlier snapshots stay unchanged.
  let portraitProof: Magazine['portraitProof'];
  const issue = current.at(-1);
  if (
    query.preview &&
    query.draft &&
    !retained &&
    issue?.id === query.draft &&
    !issue.release_at &&
    !issue.withdrawn_at &&
    issue.data.players.length
  ) {
    const row = records.find((r) => r.id === issue.id);
    const available = new Set(issue.data.players.map((p) => p.id));
    for (const p of issue.editorial.portraits ?? []) available.delete(p.player);
    for (const p of issue.teamMatches ?? []) if (p.player) available.delete(p.player);
    const suggestions =
      row && matchTeam(snapshotFrame(row).data)?.filter((p) => p.player && available.has(p.player));
    if (suggestions?.length) {
      portraitProof = { count: suggestions.length, active: query.proof === 'portraits' };
      if (portraitProof.active) issue.teamMatches = [...(issue.teamMatches ?? []), ...suggestions];
    }
  }
  const settings: Reader | null = reader
    ? { episode: reader.episode, saved: reader.saved, topics: reader.topics, favorite: reader.favorite }
    : null;
  return {
    book: bookView(b, c.handle),
    creator: { id: c.id, name: c.name, handle: c.handle, currency: c.default_currency },
    quotations,
    sources,
    frames: current,
    teamImages: teamImages([...frames, comparison]),
    portraitProof,
    comparison,
    lineupPool: pool?.view(),
    earlier: earlier.length ? earlier : undefined,
    historyLimited: historyLimited || undefined,
    nextLineage,
    index,
    archive: term ? archive.filter((a) => hits.has(a.id)) : archive,
    locked,
    reader: settings,
    rounds: views,
    seats: seats.map(seatView),
    entries,
    shared,
    offers: await offers(db, c.id, products),
    challenges: await comparisons(db, book_id, current, false, user),
  };
}
async function publicOrPreview(db: DbLike, id: string, preview?: string, buyer?: string) {
  if (!preview) return publicBook(db, id, buyer);
  return db.fm_books.findUniqueOrThrow({
    where: { id },
    include: {
      fm_studios: {
        select: {
          creators: { select: { id: true, handle: true, name: true, default_currency: true, status: true } },
        },
      },
    },
  });
}
