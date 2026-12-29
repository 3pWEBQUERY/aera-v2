import type { DbLike, creator_episodes, brand_proposals } from '@aera/db';
import type { Content } from '@aera/core/episodes';
import type { MarketAction, PartnerEpisode, Placement } from '@aera/core/market';
import { view } from './episodes';
import { guideId } from './fan-pass';
import { notFound, Problem } from './problem';

import { eligible } from './sponsors';

function summary(row: creator_episodes): PartnerEpisode {
  const { id, version, content, live, ended } = view(row);
  return { id, version, title: content.title, live, ended };
}

async function totals(
  db: DbLike,
  link: {
    creator_episodes: creator_episodes;
    clicks: number;
    impressions: number;
    brand_proposals: { brand_campaigns: { destination: string | null } };
  },
) {
  const row = link.creator_episodes;
  const { content } = view(row);
  const [votes, progress, config, active] = await Promise.all([
    content.question ? db.episode_votes.count({ where: { episode_id: row.id } }) : null,
    content.steps.length
      ? db.episode_progress.aggregate({
          where: { episode_id: row.id, guide: guideId(content) },
          _count: { _all: true, completed_at: true },
        })
      : null,
    content.steps.length
      ? db.creator_ecosystems.findUnique({
          where: { creator_id: row.creator_id },
          select: { challenge_goal: true },
        })
      : null,
    db.$queryRaw<{ n: number }[]>`select count(*)::int as n from (
      select user_id from episode_votes where episode_id=${row.id}::uuid and ${!!content.question}
      union select user_id from episode_progress where episode_id=${row.id}::uuid and ${!!content.steps.length} and guide=${guideId(content)}
    ) interactions`,
  ]);
  return {
    active: active[0]?.n ?? 0,
    clicks: link.brand_proposals.brand_campaigns.destination ? link.clicks : null,
    impressions: link.impressions,
    votes,
    saved: progress?._count._all ?? null,
    completed: progress?._count.completed_at ?? null,
    goal: config?.challenge_goal || null,
  };
}

// Called for an expanded thread only. Never send the creator's other episodes to the brand.
export async function placement(db: DbLike, p: brand_proposals, owner: boolean): Promise<Placement> {
  const [allowed, link] = await Promise.all([
    db.brand_proposals.count({ where: { ...eligible, id: p.id } }),
    db.episode_partners.findUnique({
      where: { proposal_id: p.id },
      include: {
        creator_episodes: true,
        brand_proposals: { select: { brand_campaigns: { select: { destination: true } } } },
      },
    }),
  ]);
  const options =
    !owner && allowed && !link
      ? (
          await db.creator_episodes.findMany({
            where: { creator_id: p.creator_id, published_at: { not: null }, episode_partners: null },
            orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
          })
        ).map(summary)
      : [];
  if (!link || !link.creator_episodes.published_at || link.creator_episodes.creator_id !== p.creator_id)
    return { eligible: !!allowed, options, linked: null };
  return {
    eligible: !!allowed,
    options,
    linked: {
      // An inactive link remains removable without exposing the current episode details.
      ...(allowed
        ? summary(link.creator_episodes)
        : { id: link.episode_id, title: '', version: 0, live: false, ended: false }),
      share_sales: link.share_sales,
      proposed: link.proposed_at.toISOString(),
      approved: link.approved_at?.toISOString() ?? null,
      totals: allowed && link.approved_at ? await totals(db, link) : null,
    },
  };
}

const changed = () => new Problem(409, 'placement_changed', 'Prüfe die Folge und den Auftragsstatus erneut.');

export async function managePlacement(
  db: DbLike,
  p: brand_proposals,
  owner: boolean,
  input: Extract<MarketAction, { episode: string }>,
) {
  if (
    p.state !== 'ordered' ||
    (input.action === 'suggestEpisode' && owner) ||
    (input.action === 'approveEpisode' && !owner)
  )
    throw notFound();
  const { episode } = input;
  const where = { proposal_id: p.id, episode_id: episode };
  if (input.action === 'removeEpisode') {
    if (!(await db.episode_partners.deleteMany({ where })).count) throw changed();
    return;
  }
  if (!(await db.brand_proposals.count({ where: { ...eligible, id: p.id } }))) throw changed();
  await db.$queryRaw`select id from creator_episodes where id=${episode}::uuid and creator_id=${p.creator_id}::uuid for update`;
  const row = await db.creator_episodes.findFirst({
    where: { id: episode, creator_id: p.creator_id, published_at: { not: null } },
    select: { version: true },
  });
  if (!row) throw notFound();
  if (row.version !== input.version) throw changed();
  if (input.action === 'suggestEpisode') {
    if (
      !(
        await db.episode_partners.createMany({
          data: [{ ...where, share_sales: input.share_sales ?? false }],
          skipDuplicates: true,
        })
      ).count
    )
      throw changed();
  } else {
    if (
      !(
        await db.episode_partners.updateMany({
          where: { ...where, approved_at: null },
          data: { approved_at: new Date() },
        })
      ).count
    )
      throw changed();
  }
}

// The recording and the voting window can change during a broadcast. Editorial changes
// require a fresh suggestion, even when the creator later restores the previous text.
export function partnerContent(content: Content) {
  return JSON.stringify({ ...content, replay: '', closed: false });
}

export async function releasePlacement(db: DbLike, episode_id: string) {
  const [old] = await db.episode_partners.findMany({ where: { episode_id }, select: { proposal_id: true } });
  if (!old) return;
  const removed = await db.episode_partners.deleteMany({
    where: { episode_id, proposal_id: old.proposal_id },
  });
  if (removed.count)
    await db.brand_proposals.update({
      where: { id: old.proposal_id },
      data: { revision: { increment: 1 }, new_for_brand: true, updated_at: new Date() },
    });
}

export async function reportData(db: DbLike, user: string, proposal: string, episode: string) {
  const link = await db.episode_partners.findFirst({
    where: {
      proposal_id: proposal,
      episode_id: episode,
      approved_at: { not: null },
      creator_episodes: { published_at: { not: null } },
      brand_proposals: {
        ...eligible,
        OR: [{ brand_campaigns: { user_id: user } }, { creators: { owner_user_id: user } }],
      },
    },
    include: {
      creator_episodes: true,
      brand_proposals: {
        select: {
          creator_id: true,
          creators: { select: { handle: true } },
          amount: true,
          brand_campaigns: { select: { brand: true, title: true, currency: true, destination: true } },
        },
      },
    },
  });
  if (!link?.approved_at || link.creator_episodes.creator_id !== link.brand_proposals.creator_id)
    throw notFound();
  return {
    ...summary(link.creator_episodes),
    handle: link.brand_proposals.creators.handle,
    brand: link.brand_proposals.brand_campaigns.brand,
    campaign: link.brand_proposals.brand_campaigns.title,
    approved: link.approved_at,
    amount: link.brand_proposals.amount,
    currency: link.brand_proposals.brand_campaigns.currency,
    totals: await totals(db, link),
  };
}
