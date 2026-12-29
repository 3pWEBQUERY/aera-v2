import type { Prisma, DbLike } from '@aera/db';

const account = { status: 'active', deletion_requests: { isNot: { status: 'scheduled' } } };
const published = { status: 'published', users_creators_owner_user_idTousers: account };
export const eligible: Prisma.brand_proposalsWhereInput = {
  state: 'ordered',
  creators: published,
  brand_campaigns: { state: { in: ['open', 'closed'] }, users: account },
  requests: {
    status: { in: ['accepted', 'delivering', 'delivered'] },
    orders: { status: 'paid', paid_at: { not: null } },
  },
};

// A public detail page gets only the approved credit. No proposal or order identifiers.
export async function publicCredit(db: DbLike, episode_id: string) {
  const link = await db.episode_partners.findFirst({
    where: {
      episode_id,
      approved_at: { not: null },
      creator_episodes: { published_at: { not: null } },
      brand_proposals: eligible,
    },
    select: {
      approved_at: true,
      creator_episodes: { select: { creator_id: true } },
      brand_proposals: {
        select: {
          creator_id: true,
          brand_campaigns: { select: { brand: true, destination: true } },
        },
      },
    },
  });
  if (!link?.approved_at || link.creator_episodes.creator_id !== link.brand_proposals.creator_id) return;
  return {
    creatorId: link.creator_episodes.creator_id,
    credit: { ...link.brand_proposals.brand_campaigns, since: link.approved_at.toISOString() },
  };
}

// Lists, OBS and Fan Pass display the brand name alone.
export async function episodeSponsors(db: DbLike, ids: string[]) {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  const rows = await db.episode_partners.findMany({
    where: {
      episode_id: { in: ids },
      approved_at: { not: null },
      brand_proposals: eligible,
      creator_episodes: { published_at: { not: null } },
    },
    select: {
      episode_id: true,
      creator_episodes: { select: { creator_id: true } },
      brand_proposals: { select: { creator_id: true, brand_campaigns: { select: { brand: true } } } },
    },
  });
  for (const { episode_id, creator_episodes, brand_proposals } of rows)
    if (creator_episodes.creator_id === brand_proposals.creator_id)
      names.set(episode_id, brand_proposals.brand_campaigns.brand);
  return names;
}
