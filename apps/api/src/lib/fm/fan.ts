import { z } from 'zod';
import {
  snapshot,
  contribution,
  points,
  type Result,
  type Edition,
  type Entry,
  type Rules,
  type Rule,
  type Snapshot,
  type Section,
} from '@aera/core/fm';
import { hashToken, createToken } from '@aera/core/tokens';
import type { DbLike } from '@aera/db';
import { reserveSeat, Capacity } from '@aera/db/football';
import { notFound } from '../problem';
import { bookView, conflict, filterFrame, gates, windowIds, publicBook, published, rights } from './access';
import { albumLinks } from './album';
import { entryView, seatView, roundSection } from './reader';

const uuid = z.uuid(),
  book = { book: uuid },
  stand = { ...book, stand: uuid };
export const action = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('personal'), packet: snapshot.nullable() }),
  z.strictObject({
    op: z.literal('progress'),
    ...book,
    episode: z.int().min(1).max(1000000),
    favorite: z.boolean().optional(),
    saved: z
      .array(z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/))
      .max(400)
      .optional(),
    topics: z.array(z.enum(['edition', 'result', 'sponsor', 'digest', 'push'])).optional(),
  }),
  z.strictObject({
    op: z.literal('entry'),
    ...stand,
    kind: z.enum([
      'answer',
      'transfer',
      'proposal',
      'comment',
      'support',
      'report',
      'lineup',
      'name',
      'legend',
    ]),
    round: uuid.optional(),
    parent: uuid.optional(),
    body: contribution,
  }),
  z.strictObject({ op: z.literal('seat'), ...book, round: uuid, player: z.string().max(64) }),
  z.strictObject({ op: z.literal('cancel'), ...book, seat: uuid }),
  z.strictObject({ op: z.literal('revoke'), entry: uuid }),
  z.strictObject({ op: z.literal('share'), entry: uuid }),
  z.strictObject({ op: z.literal('seen') }),
]);
export async function fanAction(db: DbLike, user_id: string, x: z.infer<typeof action>) {
  if (x.op === 'personal') {
    if (!x.packet) await db.fm_private.deleteMany({ where: { user_id } });
    else
      await db.fm_private.upsert({
        where: { user_id },
        create: { user_id, content: x.packet },
        update: { content: x.packet, updated_at: new Date() },
      });
    return {};
  }
  if (x.op === 'seen') {
    await db.fm_notices.updateMany({ where: { user_id, read_at: null }, data: { read_at: new Date() } });
    return {};
  }
  if (x.op === 'share' || x.op === 'revoke') {
    const e = await db.fm_entries.findFirst({ where: { id: x.entry, user_id } });
    if (!e) throw notFound();
    if (x.op === 'revoke') {
      const answer = e.kind === 'answer';
      await db.fm_entries.update({
        where: { id: e.id },
        data: {
          share_hash: null,
          approval: false,
          state: answer ? 'private' : e.kind === 'lineup' ? e.state : 'hidden',
          body: {
            ...(e.body as Entry),
            name: '',
            consent: false,
            quoted: false,
            publishTeam: false,
            paperConsent: false,
            showMembership: false,
            text: '',
          },
        },
      });
      return {};
    }
    if (
      e.kind !== 'lineup' ||
      e.state === 'hidden' ||
      (await db.fm_readers.count({ where: { book_id: e.book_id, user_id, blocked: true } }))
    )
      throw notFound();
    const token = createToken();
    await db.fm_entries.update({ where: { id: e.id }, data: { share_hash: hashToken(token) } });
    return { token };
  }
  const book_id = x.book;
  const b = await publicBook(db, book_id, x.op === 'progress' ? user_id : undefined);
  const key = { book_id, user_id };
  if (x.op === 'progress') {
    const { episode, favorite, saved, topics } = x;
    if (b.fm_studios.creators.status === 'deleted' && (favorite || saved || topics)) throw notFound();
    if (!(await db.fm_snapshots.count({ where: { book_id, episode, ...published() } }))) throw notFound();
    if (topics) {
      const previous = await db.fm_readers.findUnique({ where: { book_id_user_id: key } });
      // Enabling or re-enabling a channel must never send old notifications.
      if (!topics.includes('push') || !previous?.topics.includes('push'))
        await db.fm_notices.updateMany({
          where: { book_id, user_id, push_queued_at: null },
          data: { push_queued_at: new Date() },
        });
    }
    await db.fm_readers.upsert({
      where: { book_id_user_id: key },
      create: { ...key, episode, favorite, saved, topics },
      update: { episode, favorite, saved, topics, visits: { increment: 1 } },
    });
    return {};
  }
  if (x.op === 'cancel') {
    const { count } = await db.fm_seats.updateMany({
      where: {
        id: x.seat,
        user_id,
        fm_rounds: { book_id },
        OR: [
          { status: { in: ['application', 'reserved', 'wait'] } },
          { status: 'active', order_id: null, subscription_id: null },
        ],
      },
      data: { slot: null, status: 'cancelled' },
    });
    if (!count) throw conflict('buyers');
    return {};
  }
  const reader = await db.fm_readers.findUnique({ where: { book_id_user_id: key } });
  if (b.archived || reader?.blocked) throw conflict('paused');
  const round = x.round ? await db.fm_rounds.findFirst({ where: { id: x.round, book_id } }) : null;
  const s = await db.fm_snapshots.findFirst({
    where: {
      book_id,
      id: x.op === 'seat' ? (round?.snapshot_id ?? '00000000-0000-0000-0000-000000000000') : x.stand,
      ...published(),
      episode: { lte: reader?.episode ?? 2147483647 },
    },
  });
  if (!s) throw notFound();
  const access = await rights(db, b.creator_id, user_id),
    rules = await db.fm_rules.findMany({ where: { book_id } });
  const visible = filterFrame(s, rules as Rule[], access);
  if (!visible) throw notFound();
  const check = (section: Section | null) => {
    if (section && !visible.editorial.sections.includes(section)) throw notFound();
  };
  const r = round?.rules as Rules | undefined;
  if (!reader)
    await db.fm_readers.createMany({ data: [{ ...key, episode: s.episode }], skipDuplicates: true });
  if (x.op === 'seat') {
    check('sponsors');
    const member = !r?.tier || access.grants.has('tier:' + r.tier);
    if (!round || !r || r.kind !== 'sponsor' || round.closes_at <= new Date() || (!r.guaranteed && !member))
      throw conflict('deadline');
    try {
      return { seat: seatView(await reserveSeat(db, round, user_id, x.player, false, !member)) };
    } catch (e) {
      if (e instanceof Capacity) throw conflict('capacity');
      throw e;
    }
  }
  const body = x.body;
  const kind = x.kind;
  if (!body.consent) body.name = '';
  if (kind === 'answer') {
    if (
      !round ||
      !r ||
      round.snapshot_id !== s.id ||
      r.kind === 'sponsor' ||
      round.closes_at <= new Date() ||
      round.published_at
    )
      throw conflict('deadline');
    check(roundSection(r.kind));
    if (
      ['manager', 'scouts'].includes(r.kind) &&
      !visible.editorial.sections.some((k) => k === 'profiles' || k === 'squad')
    )
      throw notFound();
    if (r.kind === 'board' && !(await db.fm_eligible.count({ where: { user_id, round_id: round.id } })))
      throw conflict('eligibility');
    if (['quiz', 'board'].includes(r.kind) && (body.choice === undefined || !r.choices[body.choice]))
      throw conflict('choices');
    if (r.kind === 'scouts' && (!r.players.includes(body.player ?? '') || body.text.length > 80))
      throw conflict('choices');
    if (
      r.kind === 'manager' &&
      (body.players.length !== 5 ||
        !body.players.includes(body.captain ?? '') ||
        body.players.some((p) => !r.players.includes(p)))
    )
      throw conflict('choices');
    const [live] = await db.$queryRaw<
      { id: string }[]
    >`select id from fm_rounds where id=${round.id}::uuid and closes_at>clock_timestamp() and published_at is null for update`;
    if (!live) throw conflict('deadline');
    const previous = await db.fm_entries.findFirst({ where: { user_id, round_id: round.id, kind } });
    if (previous) {
      if (r.kind !== 'manager' || !r.changes) throw conflict('duplicate');
      const old = previous.body as Entry;
      const used = (old.used ?? 0) + body.players.filter((id) => !old.players.includes(id)).length;
      if (used > r.changes) throw conflict('duplicate');
      await db.fm_entries.update({
        where: { id: previous.id },
        data: { body: { ...body, used }, updated_at: new Date(), approval: false },
      });
      return {};
    }
  } else {
    if (x.round) throw notFound();
    check(
      kind === 'transfer'
        ? 'market'
        : kind === 'name'
          ? 'sponsors'
          : kind === 'lineup'
            ? 'lineup'
            : ['report', 'support', 'comment'].includes(kind)
              ? null
              : 'board',
    );
    if (['report', 'support', 'comment'].includes(kind)) {
      const parent = await db.fm_entries.findFirst({
        where: {
          id: x.parent ?? '00000000-0000-0000-0000-000000000000',
          book_id,
          snapshot_id: s.id,
          state: { in: ['approved', 'watch', 'signed', 'implemented', 'declined', 'deferred'] },
        },
      });
      if (!parent || !['proposal', 'transfer', 'legend', 'name', 'comment'].includes(parent.kind))
        throw notFound();
      check(parent.kind === 'transfer' ? 'market' : parent.kind === 'name' ? 'sponsors' : 'board');
      if (
        kind === 'support' &&
        (await db.fm_entries.count({ where: { kind, parent_id: parent.id, user_id } }))
      )
        throw conflict('duplicate');
    } else if (x.parent) throw notFound();
    if (kind === 'lineup') {
      if (
        body.players.length < 11 ||
        body.players.length > 18 ||
        !body.players.slice(0, 11).includes(body.captain ?? '') ||
        !body.formation
      )
        throw conflict('choices');
      const scope = { book_id, episode: { lte: s.episode }, game_day: { lte: s.game_day }, ...published() };
      const pending = (
        await db.fm_snapshots.findMany({
          where: scope,
          orderBy: [{ game_day: 'asc' }, { episode: 'asc' }, { lineage: 'asc' }],
          select: { id: true, lineage: true, episode: true, game_day: true, packet_bytes: true },
        })
      ).filter((row) => row.game_day < s.game_day || row.episode < s.episode || row.lineage <= s.lineage);
      const needed = new Set(body.players);
      while (needed.size && pending.length) {
        const batch = windowIds(pending);
        pending.length -= batch.length;
        for (const row of await db.fm_snapshots.findMany({ where: { ...scope, id: { in: batch } } })) {
          const view = filterFrame(row, rules as Rule[], access);
          if (view?.editorial.sections.includes('lineup'))
            for (const p of view.data.players) needed.delete(p.id);
        }
      }
      if (needed.size) throw conflict('player');
    } else if (!body.text && kind !== 'support') throw conflict('terms');
    if (body.player && !visible.data.players.some((p) => p.id === body.player)) throw conflict('player');
    if (
      kind === 'name' &&
      (!visible.data.players.find((p) => p.id === body.player)?.generated ||
        !(await db.fm_seats.count({
          where: {
            user_id,
            player: body.player,
            fm_rounds: { book_id },
            status: 'active',
            until_at: { gt: new Date() },
          },
        })))
    )
      throw conflict('capacity');
  }
  const created = await db.fm_entries.create({
    data: {
      ...key,
      snapshot_id: s.id,
      round_id: round?.id,
      parent_id: x.parent,
      kind,
      body,
      state: kind === 'support' ? 'approved' : kind === 'lineup' ? 'private' : 'pending',
    },
  });
  return { id: created.id };
}

export async function library(db: DbLike, user_id: string, before?: string) {
  const retained = await db.$queryRaw<{ handle: string; slug: string; title: string; section: string }[]>`
    select distinct c.handle,b.slug,b.title,r.section from entitlements e
      join creators c on c.id=e.creator_id and c.status='deleted'
      join fm_studios s on s.creator_id=c.id and s.enabled
      join fm_books b on b.creator_id=c.id and b.archived
      join fm_rules r on r.book_id=b.id and r.product_id=e.resource_id
      where e.user_id=${user_id}::uuid and e.source_type='order' and e.resource_type='product'
      and e.revoked_at is null and e.starts_at<=now() and (e.ends_at is null or e.ends_at>now())
      and exists (select 1 from fm_snapshots f where f.book_id=b.id and f.release_at<=now() and f.withdrawn_at is null
        and (r.season='' or r.season=f.season) and (r.episode=0 or r.episode=f.episode))
      order by b.title,c.handle,b.slug,r.section`;
  const [books, personal, entries, seats, notices] = await Promise.all([
    db.fm_readers.findMany({
      where: {
        user_id,
        fm_books: {
          fm_studios: { enabled: true, creators: { status: 'published' } },
          fm_snapshots: { some: published() },
        },
      },
      include: {
        fm_books: {
          include: { fm_rules: true, fm_studios: { select: { creators: { select: { handle: true } } } } },
        },
      },
    }),
    db.fm_private.findUnique({ where: { user_id } }),
    db.fm_entries.findMany({
      where: {
        user_id,
        id: before ? { lt: before } : undefined,
        fm_snapshots: published(),
        fm_books: { fm_studios: { enabled: true, creators: { status: 'published' } } },
      },
      include: {
        fm_rounds: {
          select: { kind: true, rules: true, result: true, resolved_id: true, published_at: true },
        },
        fm_decisions: { orderBy: { created_at: 'asc' } },
      },
      orderBy: { id: 'desc' },
      take: 301,
    }),
    db.fm_seats.findMany({
      where: { user_id },
      include: { fm_rounds: { select: { book_id: true, snapshot_id: true } } },
      orderBy: { created_at: 'desc' },
    }),
    db.fm_notices.findMany({ where: { user_id, read_at: null }, orderBy: { created_at: 'desc' }, take: 50 }),
  ]);
  const next = entries.length > 300 ? entries[299]!.id : undefined;
  if (next) entries.pop();
  const ids = new Map(books.map((r) => [r.book_id, r]));
  const requested = new Set([
    ...entries.flatMap((e) => [
      e.snapshot_id,
      ...e.fm_decisions.map((d) => d.snapshot_id),
      ...(e.fm_rounds?.resolved_id ? [e.fm_rounds.resolved_id] : []),
    ]),
    ...seats.map((s) => s.fm_rounds.snapshot_id),
  ]);
  const weeks = notices.flatMap((n) => {
    const reader = ids.get(n.book_id);
    if (n.kind !== 'digest' || !reader || reader.blocked || !reader.topics.includes('digest')) return [];
    const end = new Date(n.event_key.slice(7) + 'T00:00:00Z');
    if (!Number.isFinite(end.valueOf())) return [];
    return [
      {
        id: n.id,
        book_id: n.book_id,
        from: new Date(Math.max(reader.arrived_at.valueOf(), end.valueOf() - 7 * 86400000)),
        end,
      },
    ];
  });
  const frames = await db.fm_snapshots.findMany({
    where: {
      OR: [
        { id: { in: [...requested] } },
        ...weeks.map((w) => ({ book_id: w.book_id, release_at: { gte: w.from, lt: w.end } })),
      ],
      ...published(),
    },
    select: {
      id: true,
      book_id: true,
      episode: true,
      season: true,
      editorial: true,
      release_at: true,
      lineage: true,
    },
    orderBy: { release_at: 'desc' },
  });
  const byId = new Map(frames.map((f) => [f.id, f]));
  const access = new Map(
    await Promise.all(
      [...new Set(books.map((r) => r.fm_books.creator_id))].map(
        async (creator) => [creator, await rights(db, creator, user_id)] as const,
      ),
    ),
  );
  const permitted = (id: string, section: Section | null) => {
    const f = byId.get(id),
      reader = f && ids.get(f.book_id);
    if (!f || !reader || f.episode > reader.episode) return false;
    const gate = gates(reader.fm_books.fm_rules as Rule[], access.get(reader.fm_books.creator_id)!, f);
    return (f.editorial as { sections: Section[] }).sections.some(
      (k) => (!section || k === section) && !gate(k).length,
    );
  };
  const mine = entries.flatMap((e) => {
    const area =
      e.kind === 'answer'
        ? roundSection(e.fm_rounds?.kind ?? '')
        : e.kind === 'lineup'
          ? 'lineup'
          : e.kind === 'transfer'
            ? 'market'
            : e.kind === 'name'
              ? 'sponsors'
              : 'board';
    if (!permitted(e.snapshot_id, area)) return [];
    const decisions = e.fm_decisions
      .filter((d) => permitted(d.snapshot_id, area))
      .map((d) => ({ status: d.status, note: d.note, video: d.video, stand: d.snapshot_id }));
    const r = e.fm_rounds;
    const result = r?.result as Result | null;
    const rules = r?.rules as Rules | null;
    const body = e.body as Entry;
    const visible = (id: string) =>
      permitted(id, area) &&
      (!['scouts', 'manager'].includes(r?.kind ?? '') || permitted(id, 'squad') || permitted(id, 'profiles'));
    const card =
      r?.published_at && result && rules && r.resolved_id && visible(e.snapshot_id) && visible(r.resolved_id)
        ? {
            title: rules.title,
            kind: r.kind,
            stand: r.resolved_id,
            video: result.video,
            corrected: result.corrected,
            season: byId.get(e.snapshot_id)!.season,
            points:
              r.kind === 'manager'
                ? points(result.scores ?? [], body, rules.captain)
                : r.kind === 'scouts'
                  ? Number(result.winners?.includes(body.player ?? ''))
                  : r.kind === 'quiz'
                    ? Number(result.choice === body.choice)
                    : undefined,
            outcome: r.kind === 'board' ? result.outcome : undefined,
          }
        : undefined;
    return [{ ...entryView(e, user_id), book_id: e.book_id, area: area ?? 'community', decisions, card }];
  });
  return {
    retained,
    before: next,
    albums: before ? undefined : await albumLinks(db, user_id),
    books: books.map((r) => ({
      ...bookView(r.fm_books, r.fm_books.fm_studios.creators.handle),
      episode: r.episode,
      favorite: r.favorite,
      saved: r.saved,
      topics: r.topics,
    })),
    personal: (personal?.content as Snapshot) ?? null,
    entries: mine,
    seats: seats
      .filter((s) => permitted(s.fm_rounds.snapshot_id, 'sponsors'))
      .map((s) => ({ ...seatView(s), book_id: s.fm_rounds.book_id })),
    notices: notices
      .filter((n) => {
        const reader = ids.get(n.book_id);
        return reader && (n.kind === 'refund' || (!reader.blocked && reader.topics.includes(n.kind)));
      })
      .map((n) => {
        const week = weeks.find((w) => w.id === n.id);
        const issues = week
          ? frames
              .filter(
                (f) =>
                  f.book_id === week.book_id &&
                  f.release_at &&
                  f.release_at >= week.from &&
                  f.release_at < week.end &&
                  permitted(f.id, null),
              )
              .map((f) => ({
                stand: f.lineage,
                episode: f.episode,
                headline: permitted(f.id, 'cover') ? (f.editorial as Edition).headline : '',
              }))
          : undefined;
        return { id: n.id, kind: n.kind, created_at: n.created_at, book_id: n.book_id, issues };
      }),
  };
}
