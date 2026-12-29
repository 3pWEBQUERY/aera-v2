import { Prisma, type DbLike, type brand_campaigns, type brand_proposals } from '@aera/db';
import {
  canChoose,
  canDiscuss,
  marketDate,
  periodStart,
  type CampaignRow,
  type CampaignDetail,
  type MarketAction,
  type MarketList,
  type Workspace,
  type Listing,
  type Proposal,
  type Offer,
  type boardQuery,
  type deskQuery,
} from '@aera/core/market';
import type { z } from 'zod';
import { isStaff, type Auth } from '../plugins/sessions';
import { Problem, notFound } from './problem';
import { findPackages } from './sponsoring-packages';
import { eligible } from './sponsors';
import { invoices, milestones, orderSummary, sponsorSales } from './sponsor-center';
import { managePlacement, placement } from './episode-partners';
import { isMinor } from './birth-date';

const conflict = (code = 'revision_changed') =>
  new Problem(409, code, 'Bitte den aktuellen Stand der Kampagne prüfen.');
const today = () => new Date(marketDate());

const reserved = ['selected', 'ordered'];
const funding = {
  brand_proposals: { where: { state: { in: reserved } }, select: { amount: true } },
} satisfies Prisma.brand_campaignsInclude;
type Funded = brand_campaigns & { brand_proposals: { amount: number }[] };
function view(c: Funded): CampaignRow {
  const { id, brand, title, field, brief, deliverables, rights, budget, currency, revision } = c;
  return {
    id,
    brand,
    title,
    months: c.months,
    exclusive: c.exclusive,
    destination: c.destination,
    field: field as Listing['field'],
    brief,
    deliverables,
    rights,
    budget,
    currency: currency as Listing['currency'],
    revision,
    deadline: marketDate(c.deadline),
    state: c.state === 'open' && c.deadline < today() ? 'expired' : c.state,
    available: budget - c.brand_proposals.reduce((sum, p) => sum + p.amount * c.months, 0),
  };
}

export async function publicBoard(db: DbLike, query: z.infer<typeof boardQuery>): Promise<MarketList> {
  if ('id' in query) {
    const c = await db.brand_campaigns.findFirst({
      where: { id: query.id, state: 'open', deadline: { gte: today() }, users: { status: 'active' } },
      include: funding,
    });
    if (!c || (await closing(db, c.user_id))) throw notFound();
    return { items: [view(c)], more: false };
  }
  // Erst verfügbare Budgets ermitteln, danach sortieren und die Seite begrenzen.
  const { sql } = Prisma;
  const { q, field, currency, minimum, sort, page } = query;
  const order =
    sort === 'budget'
      ? sql`available desc,c.deadline,c.id`
      : sort === 'new'
        ? sql`c.id desc`
        : sql`c.deadline,c.id`;
  const rows = await db.$queryRaw<(brand_campaigns & { available: number })[]>(sql`
 select c.*, (c.budget-r.used*c.months)::int as available from brand_campaigns c
 join users u on u.id=c.user_id and u.status='active'
 cross join lateral (select coalesce(sum(p.amount),0) as used from brand_proposals p
     where p.campaign_id=c.id and p.state in ('selected','ordered')) r
 where c.state='open' and c.deadline>=${today()}::date
 and not exists(select from deletion_requests d where d.user_id=u.id and d.status='scheduled')
 and c.budget-r.used*c.months>=${minimum ?? 1}
 ${currency ? sql`and c.currency=${currency}` : Prisma.empty}
 ${field ? sql`and c.field=${field}` : Prisma.empty}
 ${q ? sql`and strpos(lower(concat_ws(' ',c.brand,c.title,c.deliverables,c.brief)), lower(${q}))>0` : Prisma.empty}
 order by ${order} limit 13 offset ${(page - 1) * 12}`);
  return {
    items: rows.slice(0, 12).map((c) => ({ ...view({ ...c, brand_proposals: [] }), available: c.available })),
    more: rows.length > 12 && page < 10000,
  };
}

async function offers(db: DbLike, creator_id: string, row: CampaignRow) {
  const keys =
    (await db.creator_ecosystems.findUnique({ where: { creator_id }, select: { package_ids: true } }))
      ?.package_ids ?? [];
  if (!keys.length) return [];
  const result = await findPackages(db, { plan: keys.map((id) => ({ id, currency: row.currency })) });
  return result.items;
}
const terms = (p: Awaited<ReturnType<typeof offers>>[number]): Offer => ({
  package_id: p.id,
  package_title: p.title,
  amount: p.amount_minor,
  days: p.delivery_days,
});
const same = (a: Offer, b: Offer) =>
  a.package_id === b.package_id &&
  a.amount === b.amount &&
  a.package_title === b.package_title &&
  a.days === b.days;
function nextPeriod(c: brand_campaigns, p: brand_proposals, followups: number) {
  const offset = p.state === 'selected' ? 0 : p.state === 'ordered' ? followups + 1 : c.months;
  return p.selected_at && offset < c.months ? periodStart(p.selected_at, offset) : null;
}

const eligibleOrder = (c: brand_campaigns, p: brand_proposals, start: Date): Prisma.requestsWhereInput => ({
  user_id: c.user_id,
  creator_id: p.creator_id,
  request_type_id: p.package_id,
  title: p.package_title,
  delivery_days: p.days,
  created_at: { gte: start },
  brand_followups: null,
  status: { in: ['open', 'accepted', 'delivering', 'delivered'] },
  orders: { status: 'paid', paid_at: { not: null }, currency: c.currency, total_minor: BigInt(p.amount) },
  brand_proposals: null,
});

export async function workspace(
  db: DbLike,
  auth: Auth,
  query: z.infer<typeof deskQuery>,
): Promise<Workspace> {
  const { page, tab } = query;
  const skip = (page - 1) * 20;
  const base: Workspace = {
    staff: isStaff(auth),
    creator: !!auth.creatorId,
    items: [],
    reports: [],
    more: false,
  };
  if (tab === 'review') {
    if (!base.staff) throw notFound();
    const pending = await db.brand_campaigns.findMany({
      where: { brand_reports: { some: { reviewed_at: null } } },
      include: {
        ...funding,
        brand_reports: { where: { reviewed_at: null }, select: { reason: true }, take: 20 },
      },
      orderBy: { id: 'asc' },
      skip,
      take: 21,
    });
    return {
      ...base,
      more: pending.length > 20,
      reports: pending
        .slice(0, 20)
        .map((c) => ({ row: view(c), reasons: c.brand_reports.map((r) => r.reason) })),
    };
  }
  if (tab === 'creator') {
    if (!auth.creatorId) return base;
    const rows = await db.brand_proposals.findMany({
      where: { creator_id: auth.creatorId },
      include: { brand_campaigns: { include: funding }, requests: { select: { status: true } } },
      orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
      skip,
      take: 21,
    });
    return {
      ...base,
      more: rows.length > 20,
      items: rows.slice(0, 20).map((p) => ({
        row: view(p.brand_campaigns),
        unread: p.new_for_creator,
        state: p.requests?.status ?? p.state,
        updated: p.updated_at.toISOString(),
      })),
    };
  }
  const rows = await db.brand_campaigns.findMany({
    where: { user_id: auth.userId },
    include: { brand_proposals: { select: { state: true, amount: true, new_for_brand: true } } },
    orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
    skip,
    take: 21,
  });
  return {
    ...base,
    more: rows.length > 20,
    items: rows.slice(0, 20).map((c) => {
      const row = view({
        ...c,
        brand_proposals: c.brand_proposals.filter((p) => reserved.includes(p.state)),
      });
      return {
        unread: c.brand_proposals.some((p) => p.new_for_brand),
        row: { ...row, count: c.brand_proposals.length },
        state: row.state,
        updated: c.updated_at.toISOString(),
      };
    }),
  };
}

export async function detail(db: DbLike, auth: Auth, id: string, thread?: string): Promise<CampaignDetail> {
  const c = await db.brand_campaigns.findUnique({
    where: { id },
    include: { ...funding, users: { select: { status: true } } },
  });
  if (!c) throw notFound();
  const row = view(c),
    owner = c.user_id === auth.userId;
  const published = row.state === 'open' && c.users.status === 'active' && !(await closing(db, c.user_id));
  const rows =
    owner || auth.creatorId
      ? await db.brand_proposals.findMany({
          where: { campaign_id: id, ...(!owner && { creator_id: auth.creatorId! }) },
          include: {
            creators: { select: { handle: true, name: true } },
            requests: { select: orderSummary },
            brand_followups: {
              orderBy: { period: 'asc' },
              include: { requests: { select: orderSummary } },
            },
            brand_notes: { orderBy: { id: 'desc' }, select: { from_brand: true }, take: 1 },
            _count: { select: { brand_notes: true } },
          },
          orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
        })
      : [];
  if (!owner && !rows.length && !published) throw notFound();
  const canApply = published && !owner && !rows.length && !!auth.creatorId && row.available > 0;
  const personal = canApply
    ? (await offers(db, auth.creatorId!, row))
        .map(terms)
        .filter((p) => p.amount * row.months <= row.available)
    : [];
  const current = new Map<string, ReturnType<typeof terms> & { handle: string }>();
  // Pro Kampagne bis 100 Bewerbungen. Das Kataloglimit gilt auch bei der erneuten Prüfung.
  for (let i = 0; i < rows.length; i += 18) {
    const group = rows.slice(i, i + 18).map((p) => ({ id: p.package_id, currency: row.currency }));
    const result = await findPackages(db, { plan: group });
    for (const p of result.items) current.set(p.id, { ...terms(p), handle: p.handle });
  }
  const activeIds = rows.filter((p) => reserved.includes(p.state)).map((p) => p.id);
  const [calendar, sales] = await Promise.all([
    milestones(db, activeIds),
    sponsorSales(db, activeIds, owner),
  ]);
  const proposals: Proposal[] = [];
  for (const p of rows) {
    const match = current.get(p.package_id);
    const expanded = thread === p.id || !owner;
    const messages = expanded
      ? await db.brand_notes.findMany({ where: { proposal_id: p.id }, orderBy: { id: 'asc' } })
      : [];
    const next = nextPeriod(c, p, p.brand_followups.length);
    const bookable = !!next && next <= new Date() && !['hidden', 'archived'].includes(c.state);
    const candidates =
      owner && expanded && bookable && next
        ? await db.requests.findMany({
            where: eligibleOrder(c, p, next),
            select: { id: true, created_at: true, status: true },
            orderBy: { created_at: 'desc' },
            take: 20,
          })
        : [];
    proposals.push({
      id: p.id,
      name: p.creators.name,
      handle: p.creators.handle,
      state: p.state,
      ...(reserved.includes(p.state) &&
        p.selected_at && {
          milestones: calendar.get(p.id) ?? [],
          invoices: invoices(p.selected_at, c.months, p.requests, p.brand_followups),
          sales: sales.get(p.id),
        }),
      revision: p.revision,
      pitch: p.pitch,
      ...(expanded && p.state === 'ordered' && { placement: await placement(db, p, owner) }),
      package_id: p.package_id,
      package_title: p.package_title,
      amount: p.amount,
      days: p.days,
      current: !!match && match.handle === p.creators.handle && same(match, p),
      created: p.created_at.toISOString(),
      updated: p.updated_at.toISOString(),
      bookable,
      next_period: next?.toISOString() ?? null,
      followups: p.brand_followups.map(({ period, requests: r }) => ({
        period,
        id: r.id,
        state: r.status,
        due: r.due_at?.toISOString() ?? null,
      })),
      order: p.requests
        ? { id: p.requests.id, state: p.requests.status, due: p.requests.due_at?.toISOString() ?? null }
        : null,
      unread: owner ? p.new_for_brand : p.new_for_creator,
      noteCount: p._count.brand_notes,
      lastByBrand: p.brand_notes[0]?.from_brand ?? null,
      notes: messages.map((n) => ({
        from_brand: n.from_brand,
        body: n.body,
        date: n.created_at.toISOString(),
      })),
      candidates: candidates.map((r) => ({ id: r.id, state: r.status, date: r.created_at.toISOString() })),
    });
  }
  const reported = !!(await db.brand_reports.count({ where: { campaign_id: id, user_id: auth.userId } }));
  const base = { row, owner, creator: !!auth.creatorId, canApply, offers: personal, proposals, reported };
  if (!owner) return base;
  const paid = proposals.flatMap((p) => p.invoices ?? []).reduce((sum, r) => sum + r.paid, 0);
  const links = await db.episode_partners.findMany({
    where: {
      approved_at: { not: null },
      creator_episodes: { published_at: { not: null } },
      brand_proposals: { ...eligible, campaign_id: id },
    },
    select: {
      clicks: true,
      impressions: true,
      creator_episodes: { select: { creator_id: true } },
      brand_proposals: { select: { creator_id: true } },
    },
  });
  const results = { episodes: 0, clicks: 0, impressions: 0 };
  for (const link of links) {
    if (link.creator_episodes.creator_id !== link.brand_proposals.creator_id) continue;
    results.episodes++;
    results.clicks += link.clicks;
    results.impressions += link.impressions;
  }
  return { ...base, paid, results };
}

// Alle Entscheidungen über dasselbe Budget laufen unter derselben Zeilensperre.
// Bei Änderungen eines Entwurfs oder einer Bewerbung gilt zusätzlich die gesehene Revision.
export async function change(db: DbLike, auth: Auth, input: MarketAction) {
  const user_id = auth.userId;
  const now = new Date();
  const account = await db.users.findUniqueOrThrow({
    where: { id: user_id },
    select: { birth_date: true, email_verified_at: true },
  });
  if (input.action === 'save' || input.action === 'publish' || input.action === 'apply') {
    if (!account.email_verified_at || isMinor(account.birth_date) || (await closing(db, user_id)))
      throw new Problem(403, 'account_ineligible', 'Für diese Aktion ist ein bestätigtes Konto nötig.');
  }
  if (input.action === 'save') {
    const { prior, data } = input;
    const update = { ...data, deadline: new Date(data.deadline), updated_at: now };
    if (!prior) {
      await db.$queryRaw`select id from users where id=${user_id}::uuid for update`;
      if (
        (await db.brand_campaigns.count({
          where: { user_id, state: { in: ['draft', 'open', 'closed'] } },
        })) >= 50
      )
        throw conflict('market_limit');
      return db.brand_campaigns.create({ data: { ...update, user_id }, select: { id: true } });
    }
    const { count } = await db.brand_campaigns.updateMany({
      where: { user_id, id: prior.id, state: 'draft', revision: prior.revision },
      data: { ...update, revision: { increment: 1 } },
    });
    if (!count) throw conflict();
    return { id: prior.id };
  }
  const id = input.campaign;
  await db.$queryRaw`select id from brand_campaigns where id=${id}::uuid for update`;
  const c = await db.brand_campaigns.findUnique({
    where: { id },
    include: { ...funding, users: { select: { status: true } } },
  });
  if (!c) throw notFound();
  const row = view(c);
  const owner = c.user_id === user_id;
  const live = row.state === 'open' && c.users.status === 'active' && !(await closing(db, c.user_id));
  const touch = async (state?: string) =>
    db.brand_campaigns.update({
      where: { id },
      data: { updated_at: new Date(), ...(state && { state, revision: { increment: 1 } }) },
      select: { id: true },
    });
  if (input.action === 'report') {
    if (!live || owner) throw notFound();
    const report = await db.brand_reports.createMany({
      data: [{ campaign_id: id, user_id, reason: input.reason }],
      skipDuplicates: true,
    });
    if (!report.count) throw conflict('already_reported');
    return { id };
  }
  if (input.action === 'apply') {
    if (!live || owner || !auth.creatorId) throw notFound();
    if ((row.months > 1 || row.exclusive || row.destination) && !input.accept_terms)
      throw conflict('terms_required');
    const creator_id = auth.creatorId;
    const valid = (await offers(db, creator_id, row)).find((o) => o.id === input.package_id);
    if (!valid || !same(terms(valid), input)) throw conflict('offer_changed');
    if (valid.amount_minor * row.months > row.available) throw conflict('insufficient_budget');
    if ((await db.brand_proposals.count({ where: { campaign_id: id } })) >= 100)
      throw conflict('market_limit');
    const inserted = await db.brand_proposals.createMany({
      data: [{ campaign_id: id, creator_id, ...terms(valid), pitch: input.pitch }],
      skipDuplicates: true,
    });
    if (!inserted.count) throw conflict('already_applied');
    return touch();
  }
  if (!('proposal' in input)) {
    if (input.action === 'hide' || input.action === 'clear') {
      if (!isStaff(auth)) throw notFound();
      if (input.revision !== c.revision) throw conflict();
      const reviewed = await db.brand_reports.updateMany({
        where: { campaign_id: id, reviewed_at: null },
        data: { reviewed_at: now },
      });
      if (!reviewed.count) throw conflict();
      if (input.action === 'clear') return { id };
      await declineWaiting(db, id, true);
      return touch('hidden');
    }
    if (!owner) throw notFound();
    if (c.revision !== input.revision) throw conflict();
    if (input.action === 'delete' && c.state === 'draft') {
      await db.brand_campaigns.delete({ where: { id } });
      return { id };
    }
    if (input.action === 'publish' && c.state === 'draft') {
      if (c.deadline < today() || c.deadline.getTime() > today().getTime() + 366 * 86400000)
        throw conflict('invalid_deadline');
      return touch('open');
    }
    if (input.action === 'close' && c.state === 'open') return touch('closed');
    if (input.action === 'archive' && ['closed', 'expired'].includes(row.state)) {
      const pending = await db.brand_proposals.count({
        where: {
          campaign_id: id,
          OR: [
            { state: 'selected' },
            { requests: { status: { in: ['open', 'accepted', 'delivering'] } } },
            {
              brand_followups: { some: { requests: { status: { in: ['open', 'accepted', 'delivering'] } } } },
            },
          ],
        },
      });
      if (pending) throw conflict('pending_orders');
      await declineWaiting(db, id, false);
      return touch('archived');
    }
    throw conflict();
  }
  const p = await db.brand_proposals.findFirst({
    where: { campaign_id: id, id: input.proposal },
    include: { creators: { select: { handle: true } } },
  });
  if (!p || (!owner && p.creator_id !== auth.creatorId)) throw notFound();
  if (p.revision !== input.revision) throw conflict();
  if (input.action === 'read') {
    await db.brand_proposals.update({
      where: { id: p.id },
      data: owner ? { new_for_brand: false } : { new_for_creator: false },
    });
    return { id };
  }
  if (['hidden', 'archived'].includes(c.state) && input.action !== 'removeEpisode')
    throw conflict('campaign_closed');
  const update = async (state: string, data: Prisma.brand_proposalsUncheckedUpdateInput = {}) => {
    const result = await db.brand_proposals.updateMany({
      where: { id: p.id, revision: p.revision },
      data: {
        ...data,
        state,
        new_for_brand: !owner,
        new_for_creator: owner,
        revision: { increment: 1 },
        updated_at: new Date(),
      },
    });
    if (!result.count) throw conflict();
    return touch();
  };
  if ('episode' in input) {
    await managePlacement(db, p, owner, input);
    return update(p.state);
  }
  if (input.action === 'note') {
    if (!canDiscuss(p.state)) throw conflict();
    if ((await db.brand_notes.count({ where: { proposal_id: p.id, from_brand: owner } })) >= 30)
      throw conflict('market_limit');
    await db.brand_notes.create({ data: { proposal_id: p.id, from_brand: owner, body: input.body } });
    return update(p.state);
  }
  if (input.action === 'withdraw') {
    if (owner) throw notFound();
    if (!canChoose(p.state) && p.state !== 'selected') throw conflict();
    return update('withdrawn');
  }
  if (!owner) throw notFound();
  if (input.action === 'link') {
    const count = await db.brand_followups.count({ where: { proposal_id: p.id } });
    const next = nextPeriod(c, p, count);
    if (!next || next > now) throw conflict();
    await db.$queryRaw`select id from requests where id=${input.request}::uuid and status <> 'awaiting_payment' for update`;
    const request = await db.requests.findFirst({
      where: { ...eligibleOrder(c, p, next), id: input.request },
    });
    if (!request) throw notFound();
    if (p.state === 'ordered') {
      await db.brand_followups.create({
        data: { proposal_id: p.id, period: count + 2, request_id: request.id },
      });
      return update('ordered');
    }
    return update('ordered', { request_id: request.id });
  }
  if (input.action === 'decline' && (canChoose(p.state) || p.state === 'selected')) return update('declined');
  if (!canChoose(p.state)) throw conflict();
  if (input.action === 'shortlist' && p.state === 'submitted') return update('shortlisted');
  if (input.action === 'select') {
    const valid = (await offers(db, p.creator_id, row)).find((o) => o.id === p.package_id);
    if (!valid || valid.handle !== p.creators.handle || !same(terms(valid), p))
      throw conflict('offer_changed');
    if (p.amount * row.months > row.available) throw conflict('insufficient_budget');
    // Different brands lock different campaigns. Serialize allocations for one creator as well.
    await db.$queryRaw`select id from creators where id=${p.creator_id}::uuid for update`;
    const prior = await db.brand_proposals.findMany({
      where: {
        creator_id: p.creator_id,
        state: { in: reserved },
        selected_at: { not: null },
        brand_campaigns: {
          field: c.field,
          state: { not: 'hidden' },
          ...(!c.exclusive && { exclusive: true }),
        },
      },
      select: { selected_at: true, brand_campaigns: { select: { months: true } } },
    });
    if (prior.some((x) => x.selected_at && periodStart(x.selected_at, x.brand_campaigns.months) > now))
      throw conflict('category_reserved');
    return update('selected', { selected_at: new Date() });
  }
  throw conflict();
}
const closing = async (db: DbLike, user_id: string) =>
  (await db.deletion_requests.count({ where: { user_id, status: 'scheduled' } })) > 0;
const declineWaiting = (db: DbLike, campaign_id: string, all: boolean) =>
  db.brand_proposals.updateMany({
    where: {
      campaign_id,
      state: { in: all ? ['submitted', 'shortlisted', 'selected'] : ['submitted', 'shortlisted'] },
    },
    data: {
      state: 'declined',
      new_for_brand: all,
      new_for_creator: true,
      revision: { increment: 1 },
      updated_at: new Date(),
    },
  });
