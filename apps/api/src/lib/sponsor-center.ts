import {
  periodStart,
  planChange,
  type Milestone,
  type MilestoneChange,
  type PlanSnapshot,
  type SponsorInvoice,
  type SponsorSales,
} from '@aera/core/market';
import type { DbLike, Prisma } from '@aera/db';
import type { Auth } from '../plugins/sessions';
import { notFound, Problem } from './problem';
import { eligible } from './sponsors';

const changed = () => new Problem(409, 'revision_changed', 'Lade den aktuellen Stand neu.');

export async function savedPlan(db: DbLike, user: string): Promise<PlanSnapshot> {
  const [row] = await db.$queryRaw<PlanSnapshot[]>`
    select plan, revision from sponsor_plans where user_id=${user}::uuid`;
  return row ? planChange.parse(row) : { revision: 0, plan: null };
}

export async function savePlan(db: DbLike, user: string, { revision, plan }: PlanSnapshot) {
  // The first save and concurrent updates must both be compare-and-set operations.
  const json = plan && JSON.stringify(plan);
  const [row] =
    revision === 0
      ? await db.$queryRaw<PlanSnapshot[]>`
        insert into sponsor_plans(user_id,plan) values(${user}::uuid,${json}::jsonb)
        on conflict do nothing returning plan,revision`
      : await db.$queryRaw<PlanSnapshot[]>`
        update sponsor_plans set plan=${json}::jsonb, revision=revision+1, updated_at=now()
        where user_id=${user}::uuid and revision=${revision} returning plan,revision`;
  if (!row) throw changed();
  return row;
}

export async function changeMilestone(db: DbLike, auth: Auth, input: MilestoneChange) {
  const [pair] = await db.$queryRaw<{ campaign: string; creator_side: boolean }[]>`
    select c.id as campaign, c.user_id<>${auth.userId}::uuid as creator_side
    from brand_proposals p join brand_campaigns c on c.id=p.campaign_id
    where p.id=${input.proposal}::uuid and p.state in ('selected','ordered')
      and c.state in ('open','closed')
      and (c.user_id=${auth.userId}::uuid or p.creator_id=${auth.creatorId ?? null}::uuid)
    for update of c, p`;
  if (!pair) throw notFound();
  if (input.action === 'add') {
    const inserted = await db.$executeRaw`
      insert into sponsor_milestones(proposal_id, creator_side, day, title)
      select ${input.proposal}::uuid,${pair.creator_side},${input.day}::date,${input.title}
      where (select count(*) from sponsor_milestones where proposal_id=${input.proposal}::uuid
        and creator_side=${pair.creator_side}) < 24`;
    if (!inserted) throw new Problem(409, 'market_limit', 'Maximal 24 eigene Termine pro Partnerschaft.');
  } else {
    // Both parties can check off a shared task. Only the author may remove it.
    const count =
      input.action === 'set'
        ? await db.$executeRaw`update sponsor_milestones set done=${input.done}, revision=revision+1
         where id=${input.id}::uuid and proposal_id=${input.proposal}::uuid and revision=${input.revision}`
        : await db.$executeRaw`delete from sponsor_milestones where id=${input.id}::uuid
         and proposal_id=${input.proposal}::uuid and creator_side=${pair.creator_side} and revision=${input.revision}`;
    if (!count) throw changed();
  }
  const updated_at = new Date();
  await db.brand_proposals.update({
    where: { id: input.proposal },
    data: { updated_at, ...(pair.creator_side ? { new_for_brand: true } : { new_for_creator: true }) },
  });
  return db.brand_campaigns.update({
    where: { id: pair.campaign },
    data: { updated_at },
    select: { id: true },
  });
}

export async function milestones(db: DbLike, ids: string[]) {
  const grouped = new Map<string, Milestone[]>();
  if (!ids.length) return grouped;
  const rows = await db.$queryRaw<(Milestone & { proposal_id: string })[]>`
    select id,proposal_id,day::text as day,creator_side,title,done,revision
    from sponsor_milestones where proposal_id=any(${ids}::uuid[]) order by day,id`;
  for (const { proposal_id, ...row } of rows) {
    const list = grouped.get(proposal_id) ?? [];
    list.push(row);
    grouped.set(proposal_id, list);
  }
  return grouped;
}

export const orderSummary = {
  id: true,
  status: true,
  due_at: true,
  orders: {
    select: {
      status: true,
      paid_at: true,
      total_minor: true,
      payments: {
        select: { refunds: { where: { status: 'succeeded' }, select: { amount_minor: true } } },
      },
    },
  },
} satisfies Prisma.requestsSelect;
type LinkedRequest = Prisma.requestsGetPayload<{ select: typeof orderSummary }>;

export function invoices(
  selected: Date,
  months: number,
  first: LinkedRequest | null,
  others: { period: number; requests: LinkedRequest }[],
): SponsorInvoice[] {
  return Array.from({ length: months }, (_, i) => {
    const period = i + 1;
    const request = i === 0 ? first : others.find((row) => row.period === period)?.requests;
    const order = request?.orders;
    const total = Number(order?.total_minor ?? 0);
    const refunded =
      order?.status === 'refunded'
        ? total
        : (order?.payments.flatMap((p) => p.refunds).reduce((sum, r) => sum + Number(r.amount_minor), 0) ??
          0);
    const paid =
      order?.paid_at && ['paid', 'partially_refunded'].includes(order.status)
        ? Math.max(0, total - refunded)
        : 0;
    return {
      period,
      start: periodStart(selected, i).toISOString(),
      paid,
      refunded,
      paid_at: order?.paid_at?.toISOString() ?? null,
      status:
        order?.status === 'disputed'
          ? 'disputed'
          : refunded
            ? paid
              ? 'partial'
              : 'refund'
            : paid
              ? 'paid'
              : 'unpaid',
      request: request?.id ?? null,
      due: request?.due_at?.toISOString() ?? null,
    };
  });
}

// Count sales from featured offers only, after approval. Never share buyer identities,
// raw tracking tags, earlier checkouts or subscription renewals with the partner.
export async function sponsorSales(db: DbLike, ids: string[], owner: boolean) {
  const sales = new Map<string, SponsorSales>();
  if (!ids.length) return sales;
  const placements = await db.episode_partners.findMany({
    where: {
      proposal_id: { in: ids },
      approved_at: { not: null },
      ...(owner && { share_sales: true }),
      creator_episodes: { published_at: { not: null } },
      brand_proposals: eligible,
    },
    select: {
      proposal_id: true,
      creator_episodes: { select: { creator_id: true } },
      brand_proposals: { select: { creator_id: true } },
    },
  });
  for (const p of placements)
    if (p.creator_episodes.creator_id === p.brand_proposals.creator_id) sales.set(p.proposal_id, []);
  if (!sales.size) return sales;
  const rows = await db.$queryRaw<(SponsorSales[number] & { proposal: string })[]>`
    with sales as (
      select l.proposal_id as proposal, pay.currency,
        pay.gross_minor - coalesce((select sum(r.amount_minor) from refunds r
          where r.payment_id=pay.id and r.status='succeeded'),0) as amount
      from episode_partners l
      join creator_episodes e on e.id=l.episode_id and e.published_at is not null
      join brand_proposals proposal on proposal.id=l.proposal_id and proposal.creator_id=e.creator_id
      join payments pay on pay.creator_id=e.creator_id and pay.paid_at>=l.approved_at
        and pay.status in ('succeeded','partially_refunded')
      left join orders o on o.id=pay.order_id
      left join subscriptions s on s.id=pay.subscription_id
      cross join lateral (select coalesce(o.utm,s.utm) as tags) tracking
      where l.proposal_id=any(${[...sales.keys()]}::uuid[]) and (l.share_sales or ${!owner})
        and coalesce(o.created_at,s.created_at)>=l.approved_at
        and tags->>'utm_source' in ('ovateo-live','ovateo-replay')
        and tags->>'utm_campaign'=e.id::text
        and (e.content->'offers') ? (tags->>'utm_medium')
        and ((s.id is not null and s.tier_id::text=tags->>'utm_medium' and not exists (
          select 1 from payments old where old.subscription_id=s.id and old.paid_at is not null
            and (old.paid_at,old.id)<(pay.paid_at,pay.id)))
          or (o.id is not null and exists (
            select 1 from order_items i where i.order_id=o.id
              and coalesce(i.product_id,i.bundle_id)::text=tags->>'utm_medium')))
    )
    select proposal,currency,count(*)::int as count,sum(amount)::float8 as amount
    from sales where amount>0 group by proposal,currency order by currency`;
  for (const { proposal, ...row } of rows) sales.get(proposal)?.push(row);
  return sales;
}
